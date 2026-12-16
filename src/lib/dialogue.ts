import {
  callStructuredAi,
  type AiKeyOverrides,
} from "./ai";
import type { CoachingEvaluation, RoleplayTurn } from "./types";

export type DialogueModeId =
  | "standup"
  | "architecture_review"
  | "exec_briefing"
  | "fde_discovery"
  | "tech_interview"
  | "behavioral_star"
  | "custom";

export type DialoguePressure = "collaborative" | "realistic" | "bar_raiser";

export interface DialogueScenarioPreset {
  id: DialogueModeId;
  category: "Day-to-Day" | "Interview" | "Custom";
  label: string;
  partnerRole: string;
  yourDefaultRole: string;
  targetTurns: number;
  description: string;
}

export const DIALOGUE_PRESETS: DialogueScenarioPreset[] = [
  {
    id: "standup",
    category: "Day-to-Day",
    label: "Daily Standup & Peer Sync",
    partnerRole: "Tech Lead / Engineering Peer",
    yourDefaultRole: "Software Engineer",
    targetTurns: 4,
    description:
      "Deliver a crisp technical update and handle quick peer follow-ups on blockers, root causes, and next steps.",
  },
  {
    id: "architecture_review",
    category: "Day-to-Day",
    label: "Architecture / Design Review",
    partnerRole: "Principal Systems Architect",
    yourDefaultRole: "Staff / Senior Engineer",
    targetTurns: 5,
    description:
      "Defend your architecture, trade-offs, failure modes, and operational boundaries under senior scrutiny.",
  },
  {
    id: "exec_briefing",
    category: "Day-to-Day",
    label: "Executive / VP Briefing",
    partnerRole: "VP of Engineering / CTO",
    yourDefaultRole: "Technical Lead",
    targetTurns: 4,
    description:
      "Translate dense technical mechanics into high-signal executive language focused on risk, ROI, and timelines.",
  },
  {
    id: "fde_discovery",
    category: "Day-to-Day",
    label: "FDE / Customer Discovery & Demo",
    partnerRole: "Enterprise Customer VP of Operations",
    yourDefaultRole: "Forward Deployed Software Engineer (FDE)",
    targetTurns: 5,
    description:
      "Bridge customer operational pain points to concrete platform capabilities (pipelines, Ontology, AIP, security).",
  },
  {
    id: "tech_interview",
    category: "Interview",
    label: "Technical / Decomposition Interview",
    partnerRole: "Staff Hiring Bar-Raiser Interviewer",
    yourDefaultRole: "Engineering Candidate",
    targetTurns: 6,
    description:
      "Multi-turn system design & domain deep-dive where the interviewer probes progressively deeper each turn.",
  },
  {
    id: "behavioral_star",
    category: "Interview",
    label: "Behavioral + Technical Depth (STAR)",
    partnerRole: "Engineering Manager Interviewer",
    yourDefaultRole: "Senior Candidate",
    targetTurns: 5,
    description:
      "Walk through a real technical project or incident—staying technically precise without slipping into vague hand-waving.",
  },
  {
    id: "custom",
    category: "Custom",
    label: "Custom Meeting or Interview",
    partnerRole: "Custom Stakeholder / Interviewer",
    yourDefaultRole: "Technical Practitioner",
    targetTurns: 5,
    description:
      "Describe any real meeting, pitch, or upcoming interview you want to rehearse back-and-forth.",
  },
];

export interface ActiveDialogueBrief {
  title: string;
  setting: string;
  yourRole: string;
  partnerRole: string;
  partnerName: string;
  objective: string;
  targetTerms: string[];
  openingLine: string;
  recommendedTurns: number;
  starterHints: string[];
}

export interface DialogueTurnResponse {
  partnerReply: string;
  coaching: CoachingEvaluation;
  isComplete: boolean;
  nextHint: string;
}

export interface DialogueDebriefSummary {
  overallScore: number;
  avgAccuracy: number;
  avgTerminology: number;
  avgFluency: number;
  readinessVerdict: string;
  topStrengths: string[];
  keyFocusAreas: string[];
}

export async function startDialogueSession(params: {
  mode: DialogueModeId;
  pressure: DialoguePressure;
  courseTitle: string;
  courseDomain: string;
  targetPersona: string;
  unitSummaries: string[];
  lexiconTerms: Array<{
    term: string;
    laymanEquivalent: string;
    technicalDefinition: string;
  }>;
  customContext?: string;
  apiKeyOverride?: AiKeyOverrides;
  preferredModel?: string | null;
}): Promise<ActiveDialogueBrief> {
  const preset =
    DIALOGUE_PRESETS.find((p) => p.id === params.mode) ?? DIALOGUE_PRESETS[0];

  const pressureGuidance =
    params.pressure === "bar_raiser"
      ? "Sound like a sharp, direct senior peer or bar-raiser: natural contractions, skeptical but genuinely engaged, reacting directly to any fuzzy claims."
      : params.pressure === "realistic"
        ? "Sound like a real colleague talking over coffee or in a working session—warm, natural contractions ('we're', 'doesn't', 'wait—so...'), curious and reactive."
        : "Sound like a friendly, encouraging teammate helping you talk through the idea aloud—relaxed, conversational, zero stiffness.";

  const systemPrompt = `You design natural, flowing spoken conversations for Professional-Techlingo's Dialogue & Interview Lab.
CRITICAL CONVERSATION FLOW RULES:
- NEVER sound like a stiff exam proctor or quiz bot ("Walk me through...", "Please define...", "Elaborate on...").
- Open like a REAL human mid-day: e.g. "Hey, quick question before we jump into the client call—...", "So I was looking at the design doc and got curious about...", "Alright, glad we have a few minutes—I've been wondering..."
- Focus on ONLY 3 to 5 crucial building-block phrases from the course so the conversation stays cohesive and repeats those core concepts naturally across turns rather than jumping across unrelated topics.
- Tone: ${pressureGuidance}

Return ONLY valid JSON matching this exact shape:
{
  "title": "Concise scenario title (4-8 words)",
  "setting": "Specific natural setting (e.g. 'Pre-meeting coffee sync' or 'Live technical screen')",
  "yourRole": "Learner's role in the conversation",
  "partnerRole": "AI partner's exact title/role",
  "partnerName": "Realistic first name (e.g. Maya, Marcus, Priya, Elena)",
  "objective": "Clear 1-sentence conversational goal",
  "targetTerms": ["3 to 5 core building-block phrases from the course lexicon"],
  "openingLine": "1 to 2 natural, relaxed spoken sentences kicking off the conversation like a real person (use contractions, zero robotic phrasing)",
  "recommendedTurns": ${preset.targetTurns},
  "starterHints": [
    "A plain-English cue of what to say next + a natural 1-sentence example using one target term",
    "A second natural conversational phrasing option"
  ]
}`;

  const userPrompt = `Conversation Format: ${preset.label} (${preset.category})
Default Partner Role: ${preset.partnerRole}
Learner Persona: ${params.targetPersona || preset.yourDefaultRole}
Course Context: ${params.courseTitle} (${params.courseDomain})
Custom User Scenario Request (if any): ${params.customContext || "None"}

Key Course Units:
${params.unitSummaries.slice(0, 6).map((u, i) => `${i + 1}. ${u}`).join("\n")}

Course Vocabulary:
${JSON.stringify(params.lexiconTerms.slice(0, 14))}`;

  const aiResult = await callStructuredAi<ActiveDialogueBrief>({
    systemPrompt,
    userPrompt,
    apiKeyOverride: params.apiKeyOverride,
    preferredModel: params.preferredModel,
  });

  if (aiResult) {
    return aiResult;
  }

  const terms = params.lexiconTerms.slice(0, 4).map((t) => t.term);
  return {
    title: `${preset.label}: ${params.courseDomain}`,
    setting: `${preset.label} (${params.courseTitle})`,
    yourRole: params.targetPersona || preset.yourDefaultRole,
    partnerRole: preset.partnerRole,
    partnerName: "Maya",
    objective:
      params.customContext?.trim() ||
      `Talk naturally and confidently through ${params.courseTitle} using core building-block phrases.`,
    targetTerms: terms.length ? terms : [params.courseDomain],
    openingLine:
      params.mode === "standup"
        ? `Hey! Quick check before standup—how's the ${params.courseDomain} piece looking today, anything tricky popping up?`
        : params.mode === "tech_interview"
          ? `Hey, great to meet you! Let's just talk this through like teammates—if we're building around ${terms[0] || params.courseDomain}, how would you explain our setup so everyone's on the same page?`
          : `Hey, glad I caught you before the meeting! Someone on the team just asked how we're handling ${terms[0] || params.courseDomain}—how would you frame that for them?`,
    recommendedTurns: preset.targetTurns,
    starterHints: [
      `Tell Maya casually that we handle this through ${terms.slice(0, 2).join(" and ") || params.courseDomain} so the system stays predictable.`,
      `Mention how ${terms[0] || params.courseDomain} protects us day-to-day without overcomplicating things.`,
    ],
  };
}

export async function processDialogueTurn(params: {
  brief: ActiveDialogueBrief;
  pressure: DialoguePressure;
  history: RoleplayTurn[];
  userMessage: string;
  apiKeyOverride?: AiKeyOverrides;
  preferredModel?: string | null;
}): Promise<DialogueTurnResponse> {
  const userTurnNumber =
    params.history.filter((t) => t.role === "user").length + 1;
  const shouldConsiderWrap = userTurnNumber >= params.brief.recommendedTurns;

  const pressureInstruction =
    params.pressure === "bar_raiser"
      ? "React directly to what they just said like a sharp, candid peer—push back naturally on anything vague ('Wait—what happens if...') in 1-2 tight spoken sentences."
      : params.pressure === "realistic"
        ? "React genuinely to the specific point they just made ('Oh nice, that makes sense—so if...', 'Yeah totally, though one thing people ask is...') in 1-2 natural spoken sentences."
        : "React warmly to what they just said and casually build on the exact same thread in 1-2 easy, natural spoken sentences.";

  const systemPrompt = `You play TWO roles for Professional-Techlingo's Dialogue Lab:
1. ${params.brief.partnerName} (${params.brief.partnerRole}) in "${params.brief.setting}".
   CRITICAL HUMAN FLOW RULES:
   - ${pressureInstruction}
   - NEVER switch topics abruptly like an interview checklist! Follow the EXACT thread of what the learner just said, acknowledging their point first, then asking one natural, connected follow-up.
   - Organically echo or use 1 of the targetTerms in your own casual speech so the learner hears how fluent speakers drop those words naturally into conversation (just like talking with a native Spanish speaker!).
   - Keep partnerReply to 1–2 short, natural spoken sentences with contractions. No bullet points, no stiff corporate essays.
2. A quiet Language & Register Coach scoring the learner's latest turn underneath.

Conversation Goal: ${params.brief.objective}
Core Building-Block Phrases: ${JSON.stringify(params.brief.targetTerms)}
Current User Turn: ${userTurnNumber} of ~${params.brief.recommendedTurns}.
${
  shouldConsiderWrap
    ? "This is the final turn—wrap up warmly and naturally like a real colleague ending a good chat ('Awesome, that actually clears it right up—thanks!'), and set isComplete: true."
    : "Keep the conversation flowing smoothly on the same thread and set isComplete: false."
}

Return ONLY valid JSON:
{
  "partnerReply": "1-2 natural, reactive spoken sentences from ${params.brief.partnerName}",
  "isComplete": ${shouldConsiderWrap ? "true" : "false"},
  "nextHint": "A crisp Pimsleur-style whisper guiding their next reply, e.g. 'Tell ${params.brief.partnerName} that we handle that through [term] so...' (empty string if isComplete is true)",
  "coaching": {
    "scores": {
      "technicalAccuracy": 84,
      "terminologyPrecision": 80,
      "executiveFluency": 82,
      "overall": 82
    },
    "passed": true,
    "summaryFeedback": "1-2 encouraging, sharp sentences: what sounded natural + 1 easy phrasing upgrade",
    "phraseUpgrades": [
      {
        "userPhrase": "exact casual phrase from the user's turn",
        "proReplacement": "natural professional phrasing",
        "reason": "brief reason why it sounds more fluent"
      }
    ],
    "upgradedProVersion": "Rewrite the user's own reply into natural, effortless spoken English (how a fluent ${params.brief.yourRole} would actually say it aloud—never robotic).",
    "usedTargetTerms": ["terms from targetTerms used accurately"],
    "missingTargetTerms": ["remaining terms from targetTerms not yet used"]
  }
}`;

  const transcript = params.history
    .map(
      (t) =>
        `${
          t.role === "partner" ? params.brief.partnerName : params.brief.yourRole
        }: ${t.content}`
    )
    .join("\n");

  const userPrompt = `Conversation Transcript So Far:
${transcript}

Learner's Latest Spoken/Typed Turn:
${params.userMessage}`;

  const aiResult = await callStructuredAi<DialogueTurnResponse>({
    systemPrompt,
    userPrompt,
    apiKeyOverride: params.apiKeyOverride,
    preferredModel: params.preferredModel,
  });

  if (aiResult) {
    return aiResult;
  }

  // Deterministic fallback when no AI key is configured
  const lower = params.userMessage.toLowerCase();
  const usedTargetTerms = params.brief.targetTerms.filter((t) =>
    lower.includes(t.toLowerCase().split(" ")[0])
  );
  const missingTargetTerms = params.brief.targetTerms.filter(
    (t) => !usedTargetTerms.includes(t)
  );
  const ratio =
    params.brief.targetTerms.length > 0
      ? usedTargetTerms.length / params.brief.targetTerms.length
      : 0.7;
  const accuracy = Math.min(95, Math.round(68 + ratio * 24));
  const terminology = Math.min(95, Math.round(58 + ratio * 35));
  const fluency = Math.min(
    95,
    Math.round(66 + Math.min(22, params.userMessage.split(/\s+/).length))
  );
  const overall = Math.round((accuracy + terminology + fluency) / 3);

  return {
    partnerReply: shouldConsiderWrap
      ? "That was clear and grounded. Thanks for walking me through the trade-offs—I feel good about moving forward from here."
      : `Got it—let me follow up on that. How specifically does ${
          missingTargetTerms[0] || "operational reliability"
        } hold up if volume spikes or a dependency degrades?`,
    isComplete: shouldConsiderWrap,
    nextHint: shouldConsiderWrap
      ? ""
      : `Try anchoring your answer on "${
          missingTargetTerms[0] || params.brief.targetTerms[0] || "architecture trade-offs"
        }" and state the concrete risk mitigation first.`,
    coaching: {
      scores: {
        technicalAccuracy: accuracy,
        terminologyPrecision: terminology,
        executiveFluency: fluency,
        overall,
      },
      passed: overall >= 68,
      summaryFeedback:
        usedTargetTerms.length > 0
          ? `Nice job working in ${usedTargetTerms.join(", ")}. Tighten your transitions and weave in ${
              missingTargetTerms[0] || "explicit trade-off language"
            } on the next turn.`
          : `Good intuitive explanation. Upgrade the register by explicitly naming ${
              missingTargetTerms.slice(0, 2).join(" and ") || "the core domain terms"
            }.`,
      phraseUpgrades:
        missingTargetTerms.length > 0
          ? [
              {
                userPhrase: params.userMessage.split(/\s+/).slice(0, 5).join(" "),
                proReplacement: `Anchor explicitly on ${missingTargetTerms[0]}`,
                reason: `Signals domain mastery to ${params.brief.partnerRole}.`,
              },
            ]
          : [],
      upgradedProVersion: `From a ${params.brief.yourRole} perspective, we address this directly through ${
        params.brief.targetTerms.slice(0, 3).join(", ") || params.brief.title
      }, ensuring predictable behavior and clear operational ownership.`,
      usedTargetTerms,
      missingTargetTerms,
    },
  };
}
