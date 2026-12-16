import OpenAI from "openai";
import type {
  CoachingEvaluation,
  PimsleurData,
  RoleplayTurn,
  Stage1Data,
  Stage2Data,
  Stage3Data,
} from "./types";

export interface GeneratedSyllabus {
  title: string;
  description: string;
  domain: string;
  accentToken: string;
  units: Array<{
    orderIndex: number;
    title: string;
    summary: string;
    laymanHook: string;
    technicalGoal: string;
    sourceExcerpt: string;
  }>;
  lexicon: Array<{
    unitOrderIndex: number;
    term: string;
    phoneticHint: string;
    laymanEquivalent: string;
    technicalDefinition: string;
    proUsageExample: string;
  }>;
}

export interface AiKeyOverrides {
  openaiKey?: string | null;
  geminiKey?: string | null;
}

export type AiBackend =
  | { provider: "gemini"; apiKey: string }
  | { provider: "openai"; client: OpenAI; apiKey: string };

export function extractAiKeyOverrides(request: Request): AiKeyOverrides {
  return {
    openaiKey: request.headers.get("x-openai-key"),
    geminiKey: request.headers.get("x-gemini-key"),
  };
}

function isGeminiKeyPrefix(key: string): boolean {
  return key.startsWith("AIza") || key.startsWith("AQ.");
}

export function resolveOpenAiApiKey(
  override?: AiKeyOverrides | string | null
): string | null {
  const raw =
    typeof override === "string" ? override : override?.openaiKey ?? null;
  const fromHeader = raw?.trim();
  if (fromHeader && fromHeader.length > 10 && !isGeminiKeyPrefix(fromHeader)) {
    return fromHeader;
  }
  const fromEnv = process.env.OPENAI_API_KEY?.trim();
  if (fromEnv && fromEnv.length > 10) return fromEnv;
  return null;
}

export function resolveGeminiApiKey(
  override?: AiKeyOverrides | string | null
): string | null {
  const rawGemini =
    typeof override === "string"
      ? isGeminiKeyPrefix(override.trim())
        ? override
        : null
      : override?.geminiKey ||
        (override?.openaiKey && isGeminiKeyPrefix(override.openaiKey.trim())
          ? override.openaiKey
          : null);

  const fromHeader = rawGemini?.trim();
  if (fromHeader && fromHeader.length > 10) return fromHeader;
  const fromEnv = process.env.GEMINI_API_KEY?.trim();
  if (fromEnv && fromEnv.length > 10) return fromEnv;
  return null;
}

export function getOpenAiClient(
  override?: AiKeyOverrides | string | null
): OpenAI | null {
  const apiKey = resolveOpenAiApiKey(override);
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

export function resolveAiBackend(
  override?: AiKeyOverrides | string | null,
  preferredModel?: string | null
): AiBackend | null {
  const geminiKey = resolveGeminiApiKey(override);
  const openaiKey = resolveOpenAiApiKey(override);

  const wantsOpenAi = Boolean(preferredModel?.startsWith("gpt-"));
  const wantsGemini = Boolean(preferredModel?.startsWith("gemini-"));

  // Honor explicit header overrides first
  const headerGemini =
    typeof override === "object" && override?.geminiKey?.trim();
  const headerOpenAi =
    typeof override === "object" &&
    override?.openaiKey?.trim() &&
    !isGeminiKeyPrefix(override.openaiKey.trim());

  if (headerGemini && geminiKey) {
    return { provider: "gemini", apiKey: geminiKey };
  }
  if (headerOpenAi && openaiKey) {
    return {
      provider: "openai",
      client: new OpenAI({ apiKey: openaiKey }),
      apiKey: openaiKey,
    };
  }

  if (wantsGemini && geminiKey) {
    return { provider: "gemini", apiKey: geminiKey };
  }
  if (wantsOpenAi && openaiKey) {
    return {
      provider: "openai",
      client: new OpenAI({ apiKey: openaiKey }),
      apiKey: openaiKey,
    };
  }

  if (geminiKey) {
    return { provider: "gemini", apiKey: geminiKey };
  }
  if (openaiKey) {
    return {
      provider: "openai",
      client: new OpenAI({ apiKey: openaiKey }),
      apiKey: openaiKey,
    };
  }
  return null;
}

export function getAiStatus(override?: AiKeyOverrides | string | null) {
  const backend = resolveAiBackend(override);
  return {
    activeProvider: backend?.provider ?? ("fallback" as const),
    hasAiKey: Boolean(backend),
    hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasServerOpenAiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };
}

const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

const GEMINI_BUILDER_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
];

const GEMINI_FAST_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
];

const RETIRED_GEMINI_MODELS = new Set(["gemini-4-argon"]);

function getFastModel(override?: string | null): string {
  return (
    override ||
    process.env.GEMINI_MODEL ||
    process.env.OPENAI_MODEL_FAST ||
    DEFAULT_GEMINI_MODEL
  );
}

function getBuilderModel(override?: string | null): string {
  // For heavy curriculum synthesis, upgrade legacy/default Flash hints to Gemini 4 Hydrogen
  // while respecting explicit Gemini 4 Neon / Carbon or OpenAI selections.
  const explicit =
    override || process.env.GEMINI_BUILDER_MODEL || process.env.GEMINI_MODEL;
  if (
    explicit &&
    (explicit.startsWith("gemini-4-") ||
      explicit.startsWith("gpt-") ||
      explicit === "gemini-3.1-pro-preview")
  ) {
    return explicit;
  }
  return DEFAULT_GEMINI_MODEL;
}

function getCoachModel(override?: string | null): string {
  return (
    override ||
    process.env.GEMINI_MODEL ||
    process.env.OPENAI_MODEL_COACH ||
    DEFAULT_GEMINI_MODEL
  );
}

function resolveProviderModel(
  provider: "gemini" | "openai",
  modelHint: string
): string {
  const isProTier =
    modelHint.includes("pro") ||
    modelHint.includes("carbon") ||
    modelHint.includes("neon") ||
    modelHint === "gpt-4o";
  if (provider === "gemini") {
    // Automatically migrate retired Gemini 2.x or deprecated Gemini 4 Argon model IDs
    if (
      modelHint.startsWith("gemini-2.") ||
      RETIRED_GEMINI_MODELS.has(modelHint)
    ) {
      return process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
    }
    if (modelHint.startsWith("gemini-4")) return modelHint;
    if (modelHint.startsWith("gemini-3")) return modelHint;
    if (modelHint.startsWith("gemini-")) return modelHint;
    return process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  }
  if (modelHint.startsWith("gpt-")) return modelHint;
  return isProTier
    ? "gpt-4o"
    : process.env.OPENAI_MODEL_FAST || "gpt-4o-mini";
}

function buildGeminiFallbackChain(
  primaryModel: string,
  taskType: "builder" | "fast" = "fast"
): string[] {
  const base =
    taskType === "builder" ? GEMINI_BUILDER_CHAIN : GEMINI_FAST_CHAIN;
  const seen = new Set<string>();
  const chain: string[] = [];
  for (const m of [primaryModel, ...base]) {
    if (!m || RETIRED_GEMINI_MODELS.has(m) || seen.has(m)) continue;
    seen.add(m);
    chain.push(m);
  }
  return chain;
}

function parseJsonClean<T>(raw: string): T {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(trimmed) as T;
}

const geminiSurfaceCache = new Map<string, "studio" | "vertex">();

function buildGeminiUrl(surface: "studio" | "vertex", model: string): string {
  if (surface === "vertex") {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
      model
    )}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
}

function isRetryableOrFailoverStatus(status: number): boolean {
  return (
    status === 404 ||
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

async function fetchGeminiSingleModel(
  apiKey: string,
  model: string,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<{
  ok: boolean;
  status: number;
  data?: {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  errorText?: string;
}> {
  const cacheKey = apiKey.slice(0, 16);
  const preferred: "studio" | "vertex" =
    geminiSurfaceCache.get(cacheKey) ?? "studio";
  const alternate: "studio" | "vertex" =
    preferred === "studio" ? "vertex" : "studio";

  const trySurface = async (surface: "studio" | "vertex") => {
    return fetch(buildGeminiUrl(surface, model), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  };

  let res = await trySurface(preferred);

  // AQ.* keys can belong to either Google AI Studio or Vertex AI Express Mode.
  if (
    !res.ok &&
    (res.status === 400 || res.status === 401 || res.status === 403) &&
    apiKey.startsWith("AQ.")
  ) {
    const fallbackRes = await trySurface(alternate);
    if (fallbackRes.ok) {
      geminiSurfaceCache.set(cacheKey, alternate);
      res = fallbackRes;
    } else if (fallbackRes.status !== 401 && fallbackRes.status !== 403) {
      res = fallbackRes;
    }
  } else if (res.ok) {
    geminiSurfaceCache.set(cacheKey, preferred);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      errorText: errBody.slice(0, 240),
    };
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return { ok: true, status: res.status, data };
}

async function fetchGeminiGenerateContent(
  apiKey: string,
  model: string,
  payload: Record<string, unknown>,
  taskType: "builder" | "fast" = "fast"
): Promise<{
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  modelUsed: string;
}> {
  const chain = buildGeminiFallbackChain(model, taskType);
  const errors: string[] = [];

  for (let i = 0; i < chain.length; i++) {
    const candidateModel = chain[i];
    // Give earlier flagship models a generous 24s window and fast backups 18s
    // so the entire failover chain finishes cleanly within Vercel's 60s limit
    const timeoutMs = i === 0 ? 24000 : 18000;

    try {
      let attempt = await fetchGeminiSingleModel(
        apiKey,
        candidateModel,
        payload,
        timeoutMs
      );

      // One quick 1s retry on the primary model if it hits a momentary 503 spike
      if (
        !attempt.ok &&
        i === 0 &&
        (attempt.status === 503 || attempt.status === 429)
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        attempt = await fetchGeminiSingleModel(
          apiKey,
          candidateModel,
          payload,
          16000
        );
      }

      if (attempt.ok && attempt.data) {
        return { ...attempt.data, modelUsed: candidateModel };
      }

      errors.push(`${candidateModel} (${attempt.status}): ${attempt.errorText || "error"}`);

      // Only stop immediately on hard invalid API key errors (401)
      if (attempt.status === 401) {
        break;
      }

      // On 403 (e.g. paid-tier Neon/Carbon on a free key), 404, 429, 500, 503, 504 -> fail over to next model!
      if (!isRetryableOrFailoverStatus(attempt.status) && attempt.status !== 403) {
        // Still try next model if it looks like a model-specific 400 (e.g. unsupported tier)
        if (attempt.status !== 400 || i >= chain.length - 1) {
          break;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "timeout/network error";
      errors.push(`${candidateModel} (timeout): ${msg}`);
    }
  }

  throw new Error(
    `Gemini API unavailable across failover models (${chain.join(" → ")}): ${errors[0] || "Unknown error"}`
  );
}

async function callJsonModel<T>(
  backend: AiBackend,
  modelHint: string,
  systemPrompt: string,
  userPrompt: string,
  taskType: "builder" | "fast" = "fast"
): Promise<T> {
  const result = await callJsonModelWithMeta<T>(
    backend,
    modelHint,
    systemPrompt,
    userPrompt,
    taskType
  );
  return result.data;
}

async function callJsonModelWithMeta<T>(
  backend: AiBackend,
  modelHint: string,
  systemPrompt: string,
  userPrompt: string,
  taskType: "builder" | "fast" = "fast"
): Promise<{ data: T; modelUsed: string }> {
  const model = resolveProviderModel(backend.provider, modelHint);

  if (backend.provider === "gemini") {
    const res = await fetchGeminiGenerateContent(
      backend.apiKey,
      model,
      {
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
        },
      },
      taskType
    );

    const text =
      res.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
      "";
    if (!text.trim()) {
      throw new Error("Gemini returned an empty JSON response.");
    }
    return { data: parseJsonClean<T>(text), modelUsed: res.modelUsed };
  }

  const completion = await backend.client.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    temperature: 0.4,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty JSON response.");
  }
  return { data: parseJsonClean<T>(content), modelUsed: model };
}

export async function callStructuredAi<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<T | null> {
  const backend = resolveAiBackend(
    params.apiKeyOverride,
    params.preferredModel
  );
  if (!backend) return null;
  return callJsonModel<T>(
    backend,
    getFastModel(params.preferredModel),
    params.systemPrompt,
    params.userPrompt,
    "fast"
  );
}

export async function transcribeAudioWithGemini(
  buffer: Buffer,
  mimeType: string,
  apiKey: string
): Promise<string> {
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const data = await fetchGeminiGenerateContent(apiKey, model, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Transcribe the spoken English audio accurately into clean plain text. Output only the transcript with no extra commentary.",
          },
          {
            inlineData: {
              mimeType: mimeType || "audio/webm",
              data: buffer.toString("base64"),
            },
          },
        ],
      },
    ],
  });

  return (
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim() || ""
  );
}

/**
 * PHASE 1: Immediate Course Syllabus + Lexicon extraction from combined multi-source chunks.
 */
export async function generateCourseSyllabus(params: {
  combinedText: string;
  sourceTitles: string[];
  requestedTitle?: string;
  targetPersona: string;
  targetAudience: string;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<{ syllabus: GeneratedSyllabus; usedAi: boolean; modelUsed: string }> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);
  const sampleText = params.combinedText.slice(0, 28000);

  if (client) {
    const systemPrompt = `You are a master language-acquisition curriculum designer (combining Pimsleur's gradual cumulative speech building with Duolingo's structured daily path) for Professional-Techlingo.
Your mission: Turn raw technical/professional source material into a progressive Day 1 -> Day 2 -> Day 3 -> Day 4+ fluency track that teaches professional technical speech like learning a new language—slowly building over time so each Day builds naturally on top of the words and sentences from earlier Days.

Pacing Rules:
- Keep each Unit/Day digestible: introduce 3 core "building-block" phrases per unit (not an overwhelming wall of jargon).
- Unit 1 (Day 1) introduces the foundational everyday building phrases.
- Unit 2 (Day 2) builds directly on Unit 1's language while adding 3 new phrases.
- Unit 3+ gradually expand into trade-offs, nuance, and leading live conversations using all earlier phrases together.

Return ONLY valid JSON matching this exact shape:
{
  "title": "Compelling concise course title",
  "description": "2-sentence overview of the cumulative verbal fluency journey",
  "domain": "Short domain label (e.g. Palantir Foundry, Cloud Architecture, Quantitative Finance)",
  "accentToken": "emerald" | "amber" | "sky" | "teal",
  "units": [
    {
      "orderIndex": 1,
      "title": "Conversational Day/Unit title (3-6 words)",
      "summary": "1-sentence summary of what you'll be able to talk through naturally",
      "laymanHook": "Plain-English intuitive hook describing the real workplace moment",
      "technicalGoal": "What the learner will comfortably say aloud by the end of this Day",
      "sourceExcerpt": "Dense 2-4 sentence factual excerpt synthesized directly from the source material for this unit"
    }
  ],
  "lexicon": [
    {
      "unitOrderIndex": 1,
      "term": "Exact professional building-block term or short phrase",
      "phoneticHint": "Pronunciation guide for tricky acronyms/terms, or empty string",
      "laymanEquivalent": "How a casual non-expert says this in everyday conversation",
      "technicalDefinition": "Accurate, concise explanation grounded in the source",
      "proUsageExample": "A natural spoken sentence (with contractions, conversational cadence) a ${params.targetPersona} would actually say aloud to ${params.targetAudience}"
    }
  ]
}
Generate 4 to 5 progressive Units (Days) and 12 to 15 building-block lexicon phrases evenly distributed (~3 per Day).`;

    const userPrompt = `Target Persona: ${params.targetPersona}
Target Audience: ${params.targetAudience}
Requested Course Title (optional): ${params.requestedTitle || "Auto-generate"}
Sources Included: ${params.sourceTitles.join(", ")}

SOURCE MATERIAL:
${sampleText}`;

    const { data: syllabus, modelUsed } =
      await callJsonModelWithMeta<GeneratedSyllabus>(
        client,
        getBuilderModel(params.preferredModel),
        systemPrompt,
        userPrompt,
        "builder"
      );
    return { syllabus, usedAi: true, modelUsed };
  }

  // Deterministic local fallback when no AI key is configured yet
  return {
    syllabus: buildFallbackSyllabus(params),
    usedAi: false,
    modelUsed: "local-fallback",
  };
}

/**
 * Ensures EVERY source in a wave gets a fair, balanced slice of characters
 * so later URLs/docs are never silently truncated away.
 */
export function buildBalancedWaveExcerpt(
  sources: Array<{ title: string; sourceType: string; rawText: string }>,
  maxTotalChars = 36000
): string {
  if (sources.length === 0) return "";
  const perSourceBudget = Math.max(
    1800,
    Math.floor(maxTotalChars / sources.length)
  );

  return sources
    .map((src) => {
      const clean = src.rawText.trim();
      let excerpt = clean;
      if (clean.length > perSourceBudget) {
        const headLen = Math.floor(perSourceBudget * 0.65);
        const tailLen = Math.floor(perSourceBudget * 0.3);
        excerpt = `${clean.slice(0, headLen)}\n\n[...middle section condensed...]\n\n${clean.slice(
          clean.length - tailLen
        )}`;
      }
      return `=== SOURCE: ${src.title} (${src.sourceType}) ===\n${excerpt}`;
    })
    .join("\n\n");
}

/**
 * WAVE SYLLABUS GENERATOR (for Massive Multi-URL Courses & Expand Course):
 * Generates a cumulative wave of 2–5 progressive Days starting at `startDayNumber`,
 * carrying forward earlier unit titles and lexicon terms without duplicates.
 */
export async function generateSyllabusWave(params: {
  sources: Array<{ title: string; sourceType: string; rawText: string }>;
  requestedTitle?: string;
  targetPersona: string;
  targetAudience: string;
  startDayNumber: number;
  targetUnitsCount: number;
  existingUnitTitles: string[];
  existingTerms: string[];
  isFirstWave: boolean;
  waveNumber: number;
  totalWaves: number;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<{ syllabus: GeneratedSyllabus; usedAi: boolean; modelUsed: string }> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);
  const unitCount = Math.max(1, Math.min(6, Math.round(params.targetUnitsCount)));
  const endDayNumber = params.startDayNumber + unitCount - 1;
  const balancedExcerpt = buildBalancedWaveExcerpt(params.sources, 36000);
  const sourceTitles = params.sources.map((s) => s.title);

  if (client) {
    const priorContext =
      params.existingUnitTitles.length > 0 || params.existingTerms.length > 0
        ? `\nCONTINUATION CONTEXT (THIS IS WAVE ${params.waveNumber} OF ${params.totalWaves}):
- Already covered Days: ${params.existingUnitTitles
            .map((t, i) => `Day ${i + 1}: ${t}`)
            .join(" | ")}
- Already taught building-block terms (DO NOT REPEAT OR DUPLICATE THESE IN THE NEW LEXICON): ${params.existingTerms
            .slice(-60)
            .join(", ")}
- Your job is to continue seamlessly from Day ${params.startDayNumber} through Day ${endDayNumber}, teaching NEW concepts from THIS wave's source material while building cumulatively on top of the earlier Days!`
        : `\nTHIS IS WAVE 1 OF ${params.totalWaves}: Start from foundational intuition on Day 1 and build step by step through Day ${endDayNumber}.`;

    const systemPrompt = `You are a master language-acquisition curriculum designer (combining Pimsleur's gradual cumulative speech building with Duolingo's structured daily path) for Professional-Techlingo.
Your mission: Turn this wave's technical/professional source material into progressive Days ${params.startDayNumber} through ${endDayNumber} of a massive cumulative fluency track.
${priorContext}

Pacing Rules:
- Generate EXACTLY ${unitCount} progressive Units with "orderIndex" numbered ${params.startDayNumber} through ${endDayNumber}.
- Cover ALL sources provided in this wave—do not ignore later sources!
- Keep each Day digestible: introduce ~3 NEW core "building-block" phrases per Day (~${unitCount * 3} new lexicon phrases total, ZERO duplicates of already-taught terms).
- Each unit's "sourceExcerpt" must contain a dense 2–4 sentence factual synthesis grounded directly in this wave's sources.

Return ONLY valid JSON matching this exact shape:
{
  "title": "${params.isFirstWave ? "Compelling concise overall course title" : params.requestedTitle || "Course Title"}",
  "description": "2-sentence overview of the cumulative verbal fluency journey",
  "domain": "Short domain label (e.g. Palantir Foundry, Cloud Architecture, Quantitative Finance)",
  "accentToken": "emerald" | "amber" | "sky" | "teal",
  "units": [
    {
      "orderIndex": ${params.startDayNumber},
      "title": "Conversational Day/Unit title (3-6 words)",
      "summary": "1-sentence summary of what you'll be able to talk through naturally",
      "laymanHook": "Plain-English intuitive hook describing the real workplace moment",
      "technicalGoal": "What the learner will comfortably say aloud by the end of this Day",
      "sourceExcerpt": "Dense 2-4 sentence factual excerpt synthesized directly from this wave's source material"
    }
  ],
  "lexicon": [
    {
      "unitOrderIndex": ${params.startDayNumber},
      "term": "Exact professional building-block term or short phrase (not already taught)",
      "phoneticHint": "Pronunciation guide for tricky acronyms/terms, or empty string",
      "laymanEquivalent": "How a casual non-expert says this in everyday conversation",
      "technicalDefinition": "Accurate, concise explanation grounded in the source",
      "proUsageExample": "A natural spoken sentence (with contractions, conversational cadence) a ${params.targetPersona} would actually say aloud to ${params.targetAudience}"
    }
  ]
}`;

    const userPrompt = `Target Persona: ${params.targetPersona}
Target Audience: ${params.targetAudience}
Requested Course Title (optional): ${params.requestedTitle || "Auto-generate"}
Wave ${params.waveNumber} of ${params.totalWaves} · Generating Days ${params.startDayNumber}–${endDayNumber}
Sources in This Wave (${sourceTitles.length}): ${sourceTitles.join(" | ")}

WAVE SOURCE MATERIAL:
${balancedExcerpt}`;

    const { data: syllabus, modelUsed } =
      await callJsonModelWithMeta<GeneratedSyllabus>(
        client,
        getBuilderModel(params.preferredModel),
        systemPrompt,
        userPrompt,
        "builder"
      );

    // Normalize orderIndex strictly to startDayNumber..endDayNumber so waves stay contiguous
    const normalizedUnits = (syllabus.units || []).slice(0, unitCount).map((u, idx) => ({
      ...u,
      orderIndex: params.startDayNumber + idx,
    }));

    const validOrderSet = new Set(normalizedUnits.map((u) => u.orderIndex));
    const normalizedLexicon = (syllabus.lexicon || []).map((item, idx) => {
      const targetOrder = validOrderSet.has(item.unitOrderIndex)
        ? item.unitOrderIndex
        : params.startDayNumber + (idx % Math.max(1, normalizedUnits.length));
      return {
        ...item,
        unitOrderIndex: targetOrder,
      };
    });

    return {
      syllabus: {
        ...syllabus,
        units: normalizedUnits,
        lexicon: normalizedLexicon,
      },
      usedAi: true,
      modelUsed,
    };
  }

  // Deterministic local fallback for wave generation
  const baseFallback = buildFallbackSyllabus({
    combinedText: balancedExcerpt,
    sourceTitles,
    requestedTitle: params.requestedTitle,
    targetPersona: params.targetPersona,
    targetAudience: params.targetAudience,
  });

  const existingLower = new Set(params.existingTerms.map((t) => t.toLowerCase()));
  const waveUnits = baseFallback.units.slice(0, unitCount).map((u, idx) => ({
    ...u,
    orderIndex: params.startDayNumber + idx,
  }));
  const waveLexicon = baseFallback.lexicon
    .filter((l) => !existingLower.has(l.term.toLowerCase()))
    .map((l, idx) => ({
      ...l,
      unitOrderIndex: params.startDayNumber + (idx % Math.max(1, waveUnits.length)),
    }));

  return {
    syllabus: {
      ...baseFallback,
      units: waveUnits,
      lexicon: waveLexicon,
    },
    usedAi: false,
    modelUsed: "local-fallback",
  };
}

/**
 * PHASE 2: On-demand cached generation of Stage 1, Stage 2, Stage 3, or Pimsleur drills for a Unit.
 */
export async function generateStage1Data(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
  unitTitle: string;
  unitSummary: string;
  laymanHook: string;
  technicalGoal: string;
  sourceExcerpt: string;
  lexiconTerms: Array<{
    term: string;
    laymanEquivalent: string;
    technicalDefinition: string;
  }>;
  priorUnitTerms?: string[];
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<Stage1Data> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const priorNote =
      params.priorUnitTerms && params.priorUnitTerms.length > 0
        ? `\nCUMULATIVE LANGUAGE RULE: The learner already practiced these earlier-day building phrases: ${params.priorUnitTerms.join(
            ", "
          )}. Naturally weave 1–2 of those familiar phrases into the concept brief and scenarios so today feels like a direct continuation of yesterday!`
        : "";

    const systemPrompt = `You design Stage 1 ("Layman Intuition") lessons for Professional-Techlingo.
Teach like a warm, natural language coach—help the learner grasp the intuitive mental model in plain conversational English BEFORE layering technical phrases.${priorNote}
Return ONLY valid JSON:
{
  "conceptBrief": {
    "headline": "Engaging plain-English headline",
    "plainEnglish": "Clear 2-3 sentence conversational explanation with zero intimidating jargon",
    "analogy": "Memorable real-world analogy",
    "whyItMatters": "Why upgrading from casual phrasing to technical fluency here earns credibility with ${params.targetAudience}",
    "keyTakeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"]
  },
  "exercises": [
    {
      "id": "s1-q1",
      "type": "mcq",
      "prompt": "Scenario-based intuition question",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Crisp explanation connecting intuition to the exact term",
      "termRef": "Optional linked term"
    },
    {
      "id": "s1-q2",
      "type": "true_false",
      "statement": "Nuanced conceptual claim to evaluate",
      "isTrue": false,
      "explanation": "Why this is true/false in practice",
      "termRef": "Optional linked term"
    }
  ]
}
Include 4 total exercises (3 mcq + 1 true_false), ensuring correctIndex varies across questions.`;

    const userPrompt = `Course: ${params.courseTitle}
Unit: ${params.unitTitle}
Summary: ${params.unitSummary}
Layman Hook: ${params.laymanHook}
Technical Goal: ${params.technicalGoal}
Source Grounding: ${params.sourceExcerpt}
Target Vocabulary: ${JSON.stringify(params.lexiconTerms)}`;

    return callJsonModel<Stage1Data>(
      client,
      getFastModel(params.preferredModel),
      systemPrompt,
      userPrompt
    );
  }

  // Fallback grounded in the unit's own terms and source excerpt
  const terms = params.lexiconTerms;
  const t0 = terms[0] ?? {
    term: params.unitTitle,
    laymanEquivalent: params.laymanHook,
    technicalDefinition: params.unitSummary,
  };
  const t1 = terms[1] ?? t0;
  return {
    conceptBrief: {
      headline: params.laymanHook,
      plainEnglish: params.sourceExcerpt || params.unitSummary,
      analogy: `Think of ${params.unitTitle} like a well-coordinated operations team where every role has an explicit contract rather than relying on guesswork.`,
      whyItMatters: `Moving from casual descriptions to precise language around ${t0.term} immediately signals fluency as a ${params.targetPersona}.`,
      keyTakeaways: [
        params.technicalGoal,
        `${t0.term}: ${t0.technicalDefinition}`,
        terms.length > 1
          ? `${t1.term}: ${t1.technicalDefinition}`
          : "Anchor every plain-English idea to a repeatable technical term.",
      ],
    },
    exercises: [
      {
        id: "fb-s1-q1",
        type: "mcq",
        prompt: `Which technical concept best corresponds to: "${t0.laymanEquivalent}"?`,
        options: [
          t0.term,
          terms[1]?.term && terms[1].term !== t0.term
            ? terms[1].term
            : "Unstructured Polling",
          terms[2]?.term && terms[2].term !== t0.term
            ? terms[2].term
            : "Manual Override",
          "Ad-hoc Speculation",
        ],
        correctIndex: 0,
        explanation: `${t0.term} means: ${t0.technicalDefinition}`,
        termRef: t0.term,
      },
      {
        id: "fb-s1-q2",
        type: "true_false",
        statement: `Using "${t0.term}" accurately in context communicates the underlying mechanism more unambiguously to ${params.targetAudience} than informal paraphrasing.`,
        isTrue: true,
        explanation: `Exact terminology compresses shared mental models so ${params.targetAudience} immediately understand the trade-offs.`,
        termRef: t0.term,
      },
      {
        id: "fb-s1-q3",
        type: "mcq",
        prompt: `What is the primary operational goal of "${params.unitTitle}"?`,
        options: [
          "To add unnecessary complexity to documentation",
          params.technicalGoal,
          "To avoid discussing trade-offs with stakeholders",
          "To replace technical specifications with informal chat",
        ],
        correctIndex: 1,
        explanation: params.unitSummary,
      },
    ],
  };
}

export async function generateStage2Data(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
  unitTitle: string;
  unitSummary: string;
  technicalGoal: string;
  sourceExcerpt: string;
  lexiconTerms: Array<{
    term: string;
    laymanEquivalent: string;
    technicalDefinition: string;
    proUsageExample: string;
  }>;
  priorUnitTerms?: string[];
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<Stage2Data> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const priorNote =
      params.priorUnitTerms && params.priorUnitTerms.length > 0
        ? `\nCUMULATIVE LANGUAGE RULE: Naturally reuse 1–2 building phrases from earlier Days (${params.priorUnitTerms.join(
            ", "
          )}) inside the layman_to_pro sentences alongside today's new terms so the learner compounds their spoken fluency over time.`
        : "";

    const systemPrompt = `You design Stage 2 ("Technical Precision & Register Upgrade") lessons for Professional-Techlingo.
Train the learner to upgrade casual statements into natural, spoken professional phrasing for a ${params.targetPersona} talking with ${params.targetAudience}. Make sentences sound like real speech (natural contractions, smooth flow—not stiff textbook definitions).${priorNote}
Return ONLY valid JSON:
{
  "registerPrimer": {
    "intro": "Short coaching overview",
    "keyUpgrades": [
      {
        "layman": "Casual phrasing",
        "pro": "Upgraded professional phrasing",
        "why": "Why the pro version lands stronger"
      }
    ]
  },
  "exercises": [
    {
      "id": "s2-m1",
      "type": "term_match",
      "prompt": "Match each layman phrase to its precise technical term.",
      "pairs": [
        { "layman": "...", "technical": "..." }
      ]
    },
    {
      "id": "s2-f1",
      "type": "fill_precision",
      "sentenceWithBlank": "Sentence containing ______ where the exact term fits.",
      "laymanHint": "plain english cue",
      "options": ["exact term", "distractor 1", "distractor 2", "distractor 3"],
      "correctOption": "exact term",
      "explanation": "Why this term fits best",
      "termRef": "exact term"
    },
    {
      "id": "s2-l1",
      "type": "layman_to_pro",
      "context": "Realistic workplace moment",
      "laymanPrompt": "A casual 1-2 sentence explanation the learner must upgrade into professional technical speech",
      "targetTerms": ["term 1", "term 2"],
      "sampleProAnswer": "Crisp executive/technical model phrasing",
      "spokenRecommended": true
    }
  ]
}
Provide 3 keyUpgrades, 1 term_match (4 pairs), 1 fill_precision, and 2 layman_to_pro spoken/written upgrade challenges.`;

    const userPrompt = `Course: ${params.courseTitle}
Unit: ${params.unitTitle}
Goal: ${params.technicalGoal}
Source Excerpt: ${params.sourceExcerpt}
Lexicon Terms: ${JSON.stringify(params.lexiconTerms)}`;

    return callJsonModel<Stage2Data>(
      client,
      getFastModel(params.preferredModel),
      systemPrompt,
      userPrompt
    );
  }

  const terms = params.lexiconTerms;
  const pairs =
    terms.length >= 2
      ? terms.slice(0, 4).map((t) => ({
          layman: t.laymanEquivalent,
          technical: t.term,
        }))
      : [
          { layman: "Plain-English mental model", technical: params.unitTitle },
          { layman: "Exact professional articulation", technical: "Technical Register" },
        ];
  const primary = terms[0] ?? {
    term: params.unitTitle,
    laymanEquivalent: "how this works in plain terms",
    technicalDefinition: params.unitSummary,
    proUsageExample: `Our architecture prioritizes ${params.unitTitle} to meet production reliability expectations.`,
  };

  return {
    registerPrimer: {
      intro: `Replace informal phrasing with exact domain terminology tailored for ${params.targetAudience}.`,
      keyUpgrades: terms.slice(0, 3).map((t) => ({
        layman: t.laymanEquivalent,
        pro: t.proUsageExample,
        why: `Anchors the explanation around "${t.term}" with clear operational precision.`,
      })),
    },
    exercises: [
      {
        id: "fb-s2-m1",
        type: "term_match",
        prompt: "Match each everyday explanation to its exact professional term.",
        pairs,
      },
      {
        id: "fb-s2-f1",
        type: "fill_precision",
        sentenceWithBlank: `In our design review, we emphasized ______ to address "${primary.laymanEquivalent}".`,
        laymanHint: primary.laymanEquivalent,
        options: [
          primary.term,
          terms[1]?.term || "Ad-hoc Mitigation",
          terms[2]?.term || "Manual Escalation",
          "Unbounded Retries",
        ],
        correctOption: primary.term,
        explanation: primary.technicalDefinition,
        termRef: primary.term,
      },
      {
        id: "fb-s2-l1",
        type: "layman_to_pro",
        context: `You are speaking as a ${params.targetPersona} addressing ${params.targetAudience}.`,
        laymanPrompt: `In simple words, we handle this by focusing on ${primary.laymanEquivalent.toLowerCase()} so things keep running smoothly.`,
        targetTerms: terms.slice(0, 3).map((t) => t.term),
        sampleProAnswer: primary.proUsageExample,
        spokenRecommended: true,
      },
    ],
  };
}

export async function generateStage3Data(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
  unitTitle: string;
  unitSummary: string;
  technicalGoal: string;
  sourceExcerpt: string;
  lexiconTerms: Array<{ term: string; technicalDefinition: string }>;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<Stage3Data> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const systemPrompt = `You design Stage 3 ("Professional Dialogue & Scenarios") roleplay simulations for Professional-Techlingo.
Return ONLY valid JSON:
{
  "scenario": {
    "title": "Realistic high-stakes scenario title",
    "setting": "Specific workplace setting (e.g. Architecture Review, Executive QBR, Customer Security Audit)",
    "yourRole": "${params.targetPersona}",
    "aiPartnerRole": "Realistic counterpart role from ${params.targetAudience}",
    "objective": "Clear goal for the 3-4 turn dialogue",
    "targetTerms": ["term1", "term2", "term3", "term4"],
    "openingLine": "Sharp, realistic opening question or pushback spoken by the AI partner",
    "followUpTopics": ["Probe 1", "Probe 2", "Probe 3"],
    "proModelResponse": "Gold-standard spoken answer demonstrating executive & technical command"
  }
}`;

    const userPrompt = `Course: ${params.courseTitle}
Unit: ${params.unitTitle}
Goal: ${params.technicalGoal}
Source Excerpt: ${params.sourceExcerpt}
Lexicon: ${JSON.stringify(params.lexiconTerms)}`;

    return callJsonModel<Stage3Data>(
      client,
      getFastModel(params.preferredModel),
      systemPrompt,
      userPrompt
    );
  }

  const targetTerms = params.lexiconTerms.slice(0, 4).map((t) => t.term);
  return {
    scenario: {
      title: `Live Defense: ${params.unitTitle}`,
      setting: `${params.targetAudience} Review Session`,
      yourRole: params.targetPersona,
      aiPartnerRole: `Senior Stakeholder (${params.targetAudience})`,
      objective: params.technicalGoal,
      targetTerms: targetTerms.length ? targetTerms : [params.unitTitle],
      openingLine: `Walk me through your approach to ${params.unitTitle}. Specifically, how do you handle the core trade-offs here without glossing over the operational risks?`,
      followUpTopics: [
        "Ask for a concrete failure mode or edge case.",
        "Challenge them to restate the trade-off concisely for an executive summary.",
      ],
      proModelResponse: `From a ${params.targetPersona} perspective, our approach to ${params.unitTitle} centers on ${targetTerms.join(", ") || params.unitSummary}. ${params.sourceExcerpt}`,
    },
  };
}

export async function generatePimsleurData(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
  unitTitle: string;
  unitSummary: string;
  sourceExcerpt: string;
  lexiconTerms: Array<{
    term: string;
    laymanEquivalent: string;
    proUsageExample: string;
  }>;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<PimsleurData> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const systemPrompt = `You design hands-free Pimsleur-style graduated audio fluency sessions for Professional-Techlingo.
Each drill prompts the learner verbally, gives them a layman cue to avoid, pauses for them to speak aloud, and then models the crisp professional phrasing to shadow.
Return ONLY valid JSON:
{
  "intro": "Short spoken welcome setting up the session",
  "drills": [
    {
      "id": "p-1",
      "order": 1,
      "conceptTag": "Short concept label",
      "narratorPrompt": "Conversational audio prompt asking the learner to say something professionally aloud",
      "laymanCue": "Avoid: '...casual version...'",
      "pauseSeconds": 7,
      "modelProResponse": "Crisp 1-2 sentence spoken expert phrasing that sounds natural out loud",
      "breakdownNote": "Quick coaching note explaining why the phrasing sounds authoritative",
      "targetTerms": ["term1", "term2"]
    }
  ]
}
Create 4 to 5 drills ending with a graduated recall synthesis drill combining earlier terms.`;

    const userPrompt = `Course: ${params.courseTitle}
Persona: ${params.targetPersona} -> ${params.targetAudience}
Unit: ${params.unitTitle}
Summary: ${params.unitSummary}
Source Excerpt: ${params.sourceExcerpt}
Lexicon: ${JSON.stringify(params.lexiconTerms)}`;

    return callJsonModel<PimsleurData>(
      client,
      getFastModel(params.preferredModel),
      systemPrompt,
      userPrompt
    );
  }

  const drills = params.lexiconTerms.slice(0, 4).map((t, idx) => ({
    id: `fb-p-${idx + 1}`,
    order: idx + 1,
    conceptTag: t.term,
    narratorPrompt: `Imagine ${params.targetAudience} asks you to explain "${t.laymanEquivalent}". Say it aloud like a ${params.targetPersona}.`,
    laymanCue: `Avoid saying: "${t.laymanEquivalent}"`,
    pauseSeconds: 7,
    modelProResponse: t.proUsageExample,
    breakdownNote: `Centering the sentence on "${t.term}" delivers precision immediately.`,
    targetTerms: [t.term],
  }));

  if (drills.length === 0) {
    drills.push({
      id: "fb-p-1",
      order: 1,
      conceptTag: params.unitTitle,
      narratorPrompt: `Summarize ${params.unitTitle} out loud in one confident sentence for ${params.targetAudience}.`,
      laymanCue: "Avoid vague fillers like 'stuff' or 'basically'.",
      pauseSeconds: 7,
      modelProResponse: params.unitSummary,
      breakdownNote: "Keep sentences crisp, active, and anchored to concrete outcomes.",
      targetTerms: [params.unitTitle],
    });
  }

  return {
    intro: `Hands-free Pimsleur Fluency Session for ${params.unitTitle}. Listen to each prompt, speak your upgraded answer aloud during the pause, and shadow the model phrasing.`,
    drills,
  };
}

/**
 * Structured Register Coaching Evaluator (Technical Accuracy, Terminology Precision, Executive Fluency)
 */
export async function evaluateResponse(params: {
  context: string;
  laymanPrompt: string;
  userResponse: string;
  targetTerms: string[];
  sampleProAnswer: string;
  targetPersona: string;
  targetAudience: string;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<CoachingEvaluation> {
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const systemPrompt = `You are an elite Executive & Technical Communication Coach for Professional-Techlingo.
Evaluate the user's spoken/written attempt to communicate like a ${params.targetPersona} addressing ${params.targetAudience}.
Score rigorously but constructively across 3 dimensions (0-100):
- technicalAccuracy: factual correctness and logical soundness
- terminologyPrecision: accurate usage of domain terms instead of vague layman words
- executiveFluency: clarity, authority, conciseness, and spoken polish

Return ONLY valid JSON:
{
  "scores": {
    "technicalAccuracy": 85,
    "terminologyPrecision": 78,
    "executiveFluency": 82,
    "overall": 82
  },
  "passed": true,
  "summaryFeedback": "2 concise sentences: praise what landed well + 1 sharp coaching lever",
  "phraseUpgrades": [
    {
      "userPhrase": "exact casual phrase from the user's response",
      "proReplacement": "upgraded professional phrasing",
      "reason": "brief explanation of why it sounds more credible"
    }
  ],
  "upgradedProVersion": "Rewrite the USER'S OWN answer into a crisp, natural spoken professional version they can listen to and repeat aloud.",
  "usedTargetTerms": ["terms from targetTerms the user accurately used"],
  "missingTargetTerms": ["terms from targetTerms not yet used"]
}
Set passed = true when overall >= 70.`;

    const userPrompt = `Scenario Context: ${params.context}
Layman Baseline Prompt: ${params.laymanPrompt}
Target Terms: ${JSON.stringify(params.targetTerms)}
Reference Model Answer: ${params.sampleProAnswer}

USER'S RESPONSE:
${params.userResponse}`;

    return callJsonModel<CoachingEvaluation>(
      client,
      getCoachModel(params.preferredModel),
      systemPrompt,
      userPrompt
    );
  }

  // Smart deterministic fallback rubric when no OpenAI API key is configured
  return evaluateResponseHeuristic(params);
}

export async function generateRoleplayTurn(params: {
  scenarioTitle: string;
  setting: string;
  yourRole: string;
  aiPartnerRole: string;
  objective: string;
  targetTerms: string[];
  proModelResponse: string;
  history: RoleplayTurn[];
  userMessage: string;
  apiKeyOverride?: AiKeyOverrides | string | null;
  preferredModel?: string | null;
}): Promise<{
  coaching: CoachingEvaluation;
  partnerReply: string;
  isComplete: boolean;
}> {
  const userTurnCount =
    params.history.filter((t) => t.role === "user").length + 1;
  const shouldWrapUp = userTurnCount >= 3;
  const client = resolveAiBackend(params.apiKeyOverride, params.preferredModel);

  if (client) {
    const systemPrompt = `You play TWO roles simultaneously for Professional-Techlingo's Stage 3 Roleplay:
1. "${params.aiPartnerRole}" in "${params.setting}" having a realistic, concise spoken dialogue with the user ("${params.yourRole}").
2. An Executive & Technical Communication Coach scoring the user's latest turn.

Objective: ${params.objective}
Target Vocabulary: ${JSON.stringify(params.targetTerms)}
Current User Turn #: ${userTurnCount} (wrap up gracefully with final assessment when turn >= 3 and response is solid).

Return ONLY valid JSON:
{
  "partnerReply": "Realistic 2-3 sentence spoken response from ${params.aiPartnerRole}. Either ask a sharp follow-up probe or, if isComplete is true, give realistic sign-off.",
  "isComplete": ${shouldWrapUp ? "true or false" : "false"},
  "coaching": {
    "scores": { "technicalAccuracy": 84, "terminologyPrecision": 80, "executiveFluency": 82, "overall": 82 },
    "passed": true,
    "summaryFeedback": "Crisp 1-2 sentence coaching insight on this turn.",
    "phraseUpgrades": [
      { "userPhrase": "casual phrase used", "proReplacement": "upgraded phrasing", "reason": "why" }
    ],
    "upgradedProVersion": "How a seasoned ${params.yourRole} would have delivered this exact turn aloud.",
    "usedTargetTerms": [],
    "missingTargetTerms": []
  }
}`;

    const transcript = params.history
      .map((t) => `${t.role === "partner" ? params.aiPartnerRole : params.yourRole}: ${t.content}`)
      .join("\n");

    const userPrompt = `Dialogue so far:
${transcript}

Latest user response:
${params.userMessage}`;

    return callJsonModel<{
      coaching: CoachingEvaluation;
      partnerReply: string;
      isComplete: boolean;
    }>(client, getCoachModel(params.preferredModel), systemPrompt, userPrompt);
  }

  // Deterministic fallback when no OpenAI key is configured
  const coaching = evaluateResponseHeuristic({
    context: `${params.scenarioTitle} (${params.setting})`,
    laymanPrompt: params.objective,
    userResponse: params.userMessage,
    targetTerms: params.targetTerms,
    sampleProAnswer: params.proModelResponse,
    targetPersona: params.yourRole,
    targetAudience: params.aiPartnerRole,
  });

  const missing = coaching.missingTargetTerms;
  let partnerReply: string;
  if (shouldWrapUp) {
    partnerReply =
      "That gives me strong confidence in the architecture. Your trade-offs are clear—let's sign off on this design and share the summary with leadership.";
  } else if (missing.length > 0) {
    partnerReply = `Good framing so far. Let me push a bit deeper: how specifically does "${missing[0]}" factor into your failure handling under peak load?`;
  } else {
    partnerReply =
      "Solid technical precision. If an executive joins the call right now and asks for the 10-second risk takeaway, how do you frame it?";
  }

  return {
    coaching,
    partnerReply,
    isComplete: shouldWrapUp,
  };
}

function evaluateResponseHeuristic(params: {
  context: string;
  laymanPrompt: string;
  userResponse: string;
  targetTerms: string[];
  sampleProAnswer: string;
  targetPersona: string;
  targetAudience: string;
}): CoachingEvaluation {
  const lower = params.userResponse.toLowerCase();
  const words = params.userResponse.trim().split(/\s+/).filter(Boolean);

  const usedTargetTerms: string[] = [];
  const missingTargetTerms: string[] = [];

  for (const term of params.targetTerms) {
    const tokens = term
      .toLowerCase()
      .replace(/[()]/g, "")
      .split(/[\s-]+/)
      .filter((w) => w.length > 3);
    const matched =
      lower.includes(term.toLowerCase()) ||
      (tokens.length > 0 && tokens.some((tok) => lower.includes(tok)));
    if (matched) usedTargetTerms.push(term);
    else missingTargetTerms.push(term);
  }

  const termRatio =
    params.targetTerms.length > 0
      ? usedTargetTerms.length / params.targetTerms.length
      : 0.7;

  const casualPatterns: Array<[RegExp, string, string]> = [
    [/\b(stuff|things)\b/i, "specific system components / operational guarantees", "Replace vague placeholders with exact architectural nouns."],
    [/\b(breaks|dies|crashes)\b/i, "degrades or experiences a node outage", "Use precise operational failure terminology."],
    [/\b(backups?|extra copies)\b/i, "multi-AZ redundancy", "Specify the redundancy model rather than generic 'backups'."],
    [/\b(really fast|snappy|super quick)\b/i, "low p99 tail latency", "Quantify performance with latency percentiles."],
    [/\b(basically|just|kind of|sort of)\b/i, "(omit hedging filler)", "Removing hedges immediately boosts executive authority."],
    [/\b(mess up|screw up|double charge)\b/i, "duplicate side effects", "Describe state anomalies precisely."],
  ];

  const phraseUpgrades: CoachingEvaluation["phraseUpgrades"] = [];
  for (const [regex, replacement, reason] of casualPatterns) {
    const m = params.userResponse.match(regex);
    if (m) {
      phraseUpgrades.push({
        userPhrase: m[0],
        proReplacement: replacement,
        reason,
      });
    }
  }

  const lengthBonus = Math.min(20, Math.floor(words.length / 2));
  const terminologyPrecision = Math.min(
    98,
    Math.max(42, Math.round(45 + termRatio * 48 - phraseUpgrades.length * 4))
  );
  const technicalAccuracy = Math.min(
    96,
    Math.max(50, Math.round(58 + termRatio * 28 + lengthBonus * 0.5))
  );
  const executiveFluency = Math.min(
    96,
    Math.max(48, Math.round(62 + lengthBonus - phraseUpgrades.length * 6))
  );
  const overall = Math.round(
    (technicalAccuracy + terminologyPrecision + executiveFluency) / 3
  );

  if (phraseUpgrades.length === 0 && missingTargetTerms.length > 0) {
    phraseUpgrades.push({
      userPhrase: words.slice(0, 4).join(" ") || "your opening phrase",
      proReplacement: `Anchor explicitly on "${missingTargetTerms[0]}"`,
      reason: `Integrating "${missingTargetTerms[0]}" sharpens your register for ${params.targetAudience}.`,
    });
  }

  const summaryFeedback =
    overall >= 75
      ? `Strong professional framing—you captured ${usedTargetTerms.length} of ${params.targetTerms.length} target terms cleanly. ${
          missingTargetTerms.length > 0
            ? `Try weaving in "${missingTargetTerms[0]}" to push terminology precision into the 90s.`
            : "Shadow the upgraded version once aloud to lock in cadence."
        }`
      : `Good intuitive foundation, but the phrasing still leans conversational. Integrate ${
          missingTargetTerms.slice(0, 2).join(" and ") || "the target terms"
        } and practice the upgraded version aloud below.`;

  return {
    scores: {
      technicalAccuracy,
      terminologyPrecision,
      executiveFluency,
      overall,
    },
    passed: overall >= 68,
    summaryFeedback,
    phraseUpgrades: phraseUpgrades.slice(0, 3),
    upgradedProVersion: params.sampleProAnswer,
    usedTargetTerms,
    missingTargetTerms,
  };
}

function buildFallbackSyllabus(params: {
  combinedText: string;
  sourceTitles: string[];
  requestedTitle?: string;
  targetPersona: string;
  targetAudience: string;
}): GeneratedSyllabus {
  const paragraphs = params.combinedText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 40);

  const unitCount = Math.min(4, Math.max(2, Math.ceil(paragraphs.length / 2)));
  const perUnit = Math.max(1, Math.ceil(paragraphs.length / unitCount));

  const title =
    params.requestedTitle?.trim() ||
    `${params.sourceTitles[0] || "Technical Mastery"} Fluency Track`;

  // Extract capitalized multi-word or technical-looking keywords for fallback lexicon
  const rawMatches =
    params.combinedText.match(/\b[A-Z][a-zA-Z0-9-]{3,}(?:\s+[A-Z][a-zA-Z0-9-]{2,}){0,2}\b/g) ||
    [];
  const stopWords = new Set([
    "The",
    "This",
    "That",
    "When",
    "With",
    "From",
    "Into",
    "Your",
    "Their",
    "They",
    "There",
    "These",
    "What",
    "Which",
    "Because",
    "Although",
    "However",
  ]);
  const uniqueTerms = Array.from(
    new Set(rawMatches.filter((w) => !stopWords.has(w.split(" ")[0])))
  ).slice(0, 10);

  const units = Array.from({ length: unitCount }, (_, i) => {
    const slice = paragraphs.slice(i * perUnit, (i + 1) * perUnit);
    const excerpt = slice.join(" ").slice(0, 600) || params.combinedText.slice(0, 500);
    const firstSentence = excerpt.split(/[.!?]/)[0]?.trim() || `Core Module ${i + 1}`;
    const shortTitle =
      firstSentence.split(/\s+/).slice(0, 6).join(" ").replace(/[,:;]+$/, "") ||
      `Core Concepts — Part ${i + 1}`;

    return {
      orderIndex: i + 1,
      title: shortTitle.length > 52 ? `${shortTitle.slice(0, 49)}...` : shortTitle,
      summary: excerpt.slice(0, 180) + (excerpt.length > 180 ? "..." : ""),
      laymanHook: `Understand the core plain-English mechanics behind ${shortTitle}.`,
      technicalGoal: `Articulate ${shortTitle} with precision as a ${params.targetPersona} speaking to ${params.targetAudience}.`,
      sourceExcerpt: excerpt,
    };
  });

  const lexicon = (uniqueTerms.length ? uniqueTerms : ["Core Architecture", "Operational Trade-off", "Domain Precision", "System Reliability"]).map(
    (term, idx) => ({
      unitOrderIndex: (idx % unitCount) + 1,
      term,
      phoneticHint: "",
      laymanEquivalent: `Everyday way of describing ${term}`,
      technicalDefinition: `Key domain concept extracted from ${params.sourceTitles[0] || "your uploaded source"} relating to ${term}.`,
      proUsageExample: `As a ${params.targetPersona}, we align our design around ${term} to give ${params.targetAudience} clear predictability.`,
    })
  );

  return {
    title,
    description: `Structured 3-stage fluency track built from ${params.sourceTitles.join(", ")} for ${params.targetPersona} communication. (Add an OpenAI API key in Settings for full LLM-authored lessons.)`,
    domain: "Custom Material",
    accentToken: "teal",
    units,
    lexicon,
  };
}
