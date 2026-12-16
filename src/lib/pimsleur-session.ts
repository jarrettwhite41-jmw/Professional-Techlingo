import { callStructuredAi, type AiKeyOverrides } from "./ai";

export type PimsleurBeatKind =
  | "narrator_intro"
  | "conversation_listen"
  | "building_word"
  | "sentence_variation"
  | "guided_reply"
  | "spiral_conversation"
  | "finale_reenactment";

export type RecallIntervalTag =
  | "new"
  | "25s_recall"
  | "2m_recall"
  | "10m_spiral"
  | "prior_day";

export type PimsleurPaceMode = "relaxed" | "standard" | "brisk" | "untimed";

export interface PimsleurBeat {
  id: string;
  kind: PimsleurBeatKind;
  speakerLabel: string; // e.g. "Coach", "Maya", "Devon"
  /** Exact spoken line delivered by the speaker before any pause */
  spokenPrompt: string;
  /** Optional conversational partner line spoken right before your turn */
  partnerLine?: string;
  /** Plain-English intent cue (like Pimsleur's "How do you say...?") */
  laymanCue?: string;
  /**
   * True Pimsleur End-to-Start Back-Chaining steps (for multi-word building phrases).
   * Example for "governed Ontology writeback":
   * ["writeback", "Ontology writeback", "governed Ontology writeback"]
   */
  backchainSteps?: string[];
  /** Graduated Interval Recall stage inside the chapter/episode */
  recallIntervalTag?: RecallIntervalTag;
  /** Base seconds of silence for the learner to speak aloud (0 for pure listening beats) */
  pauseSeconds: number;
  /** Natural spoken response revealed & spoken after the pause */
  modelAnswer?: string;
  /** Base shadow-and-repeat pause after hearing the model answer */
  shadowSeconds?: number;
  /** Crucial building-block words recurring in this beat */
  buildingWords: string[];
  /** Brief visual follow-along note */
  coachingNote?: string;
}

export interface StudyBookletItem {
  id: string;
  title: string;
  format: "Conversation Excerpt" | "Slack Thread" | "Read-Aloud Passage";
  lines: Array<{
    speaker?: string;
    text: string;
    highlightedWords: string[];
  }>;
  plainEnglishGist: string;
}

export interface PimsleurChapter {
  chapterNumber: number;
  totalChapters: number;
  dayNumber: number;
  title: string;
  storylineSetting: string;
  estimatedMinutes: number;
  /** The 3 core building-block words/phrases slowly mastered in this chapter */
  buildingWords: Array<{
    phrase: string;
    laymanMeaning: string;
    pronunciationTip?: string;
  }>;
  /** Words carried forward from earlier chapters/days */
  carriedOverWords: string[];
  beats: PimsleurBeat[];
  /** Pimsleur-style Study Booklet / Read-Aloud Companion using ONLY unlocked vocabulary */
  studyBooklet: StudyBookletItem[];
}

function countWords(text?: string): number {
  if (!text) return 0;
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Generates authentic Pimsleur End-to-Start Back-Chaining chunks for multi-word
 * technical phrases so English end-of-phrase cadence stays natural.
 * Example: "governed Ontology writeback" ->
 *   ["writeback", "Ontology writeback", "governed Ontology writeback"]
 */
export function buildEndToStartBackchain(phrase: string): string[] {
  const clean = phrase.trim().replace(/\s+/g, " ");
  if (!clean) return [];
  const words = clean.split(" ");
  if (words.length <= 1) return [];
  if (words.length === 2) {
    return [words[1], clean];
  }
  // Up to 4 progressive chunks from the end backwards
  const steps: string[] = [];
  const maxSteps = Math.min(4, words.length);
  const startFrom = words.length - maxSteps;
  for (let i = words.length - 1; i >= startFrom; i--) {
    steps.push(words.slice(i).join(" "));
  }
  if (steps[steps.length - 1] !== clean) {
    steps.push(clean);
  }
  return steps;
}

/**
 * Computes an unhurried, word-count-aware pause duration for a Pimsleur beat.
 * Returns -1 when paceMode === "untimed" (wait for learner tap / Spacebar).
 */
export function computeComfortablePauseSeconds(
  beat: Pick<PimsleurBeat, "kind" | "pauseSeconds" | "shadowSeconds" | "modelAnswer" | "spokenPrompt">,
  paceMode: PimsleurPaceMode,
  isShadow = false
): number {
  if (!isShadow && beat.pauseSeconds <= 0) return 0;
  if (paceMode === "untimed") return -1;

  const targetWords = Math.max(2, countWords(beat.modelAnswer || beat.spokenPrompt));
  const multiplier =
    paceMode === "relaxed" ? 1.45 : paceMode === "brisk" ? 0.75 : 1.0;

  if (isShadow) {
    const baseShadow = Math.max(
      beat.shadowSeconds ?? 6,
      Math.ceil(targetWords * 0.65) + 4
    );
    const scaled = Math.round(baseShadow * multiplier);
    return Math.max(4, Math.min(20, scaled));
  }

  let baseSpeak: number;
  switch (beat.kind) {
    case "building_word":
      baseSpeak = Math.max(beat.pauseSeconds || 8, Math.ceil(targetWords * 0.8) + 5);
      break;
    case "sentence_variation":
      baseSpeak = Math.max(beat.pauseSeconds || 11, Math.ceil(targetWords * 0.85) + 6);
      break;
    case "guided_reply":
    case "spiral_conversation":
    case "finale_reenactment":
      baseSpeak = Math.max(beat.pauseSeconds || 14, Math.ceil(targetWords * 0.95) + 7);
      break;
    default:
      baseSpeak = Math.max(beat.pauseSeconds || 8, 6);
  }

  const scaled = Math.round(baseSpeak * multiplier);
  return Math.max(5, Math.min(35, scaled));
}

/**
 * Pause duration for each short back-chaining chunk repeat.
 * Returns -1 when paceMode === "untimed".
 */
export function computeBackchainStepPauseSeconds(
  chunkText: string,
  paceMode: PimsleurPaceMode
): number {
  if (paceMode === "untimed") return -1;
  const words = Math.max(1, countWords(chunkText));
  const base = Math.max(4, Math.ceil(words * 0.8) + 3);
  const multiplier =
    paceMode === "relaxed" ? 1.4 : paceMode === "brisk" ? 0.75 : 1.0;
  return Math.max(3, Math.min(12, Math.round(base * multiplier)));
}

export async function generatePimsleurChapter(params: {
  courseTitle: string;
  courseDomain: string;
  targetPersona: string;
  targetAudience: string;
  dayNumber: number;
  chapterNumber: number;
  totalChapters: number;
  focusUnits: Array<{ title: string; summary: string; sourceExcerpt: string }>;
  focusTerms: Array<{
    term: string;
    laymanEquivalent: string;
    technicalDefinition: string;
    proUsageExample: string;
  }>;
  spiralReviewTerms: Array<{
    term: string;
    laymanEquivalent: string;
    proUsageExample: string;
  }>;
  apiKeyOverride?: AiKeyOverrides;
  preferredModel?: string | null;
}): Promise<PimsleurChapter> {
  const isFirst = params.chapterNumber === 1;
  const isFinal = params.chapterNumber === params.totalChapters;

  const systemPrompt = `You are a master Pimsleur-method language designer for Professional-Techlingo, grounded in Paul Pimsleur's 4 pillars:
1. PRINCIPLE OF ANTICIPATION: Always prompt the learner to assemble & speak the answer aloud BEFORE Devon models it.
2. GRADUATED INTERVAL RECALL (5s -> 25s -> 2m -> 10m): Inside this single 5-minute chapter, introduce phrase #1, immediately drill it ("new"), re-elicit it ~25s later in a fresh sentence ("25s_recall"), introduce phrase #2 ("new"), then re-elicit phrase #1 + #2 together ~2 minutes later in a live reply to Maya ("2m_recall"), and weave in earlier chapters/days ("10m_spiral" or "prior_day")!
3. TRUE END-TO-START BACK-CHAINING: For multi-word technical phrases in "building_word" beats, ALWAYS supply "backchainSteps" built FROM THE LAST WORD BACKWARDS (e.g. for "governed Ontology writeback" -> ["writeback", "Ontology writeback", "governed Ontology writeback"]) so the learner locks in natural English end-of-phrase cadence!
4. ORGANIC CONVERSATION & CORE STRUCTURAL VOCABULARY: NEVER read textbook definitions or isolated quiz questions. The ENTIRE chapter is ONE continuous, natural workplace conversation between Maya (curious colleague/stakeholder) and Devon (fluent ${params.targetPersona}), guided by a warm, unhurried Coach voice. Focus on ONLY 3 crucial building-block phrases and repeat them naturally across 5–6 DIFFERENT everyday sentences.
${
  params.spiralReviewTerms.length > 0
    ? `- CUMULATIVE SPIRAL RULE: Weave at least 2 words from earlier chapters/days (${params.spiralReviewTerms
        .map((t) => t.term)
        .join(", ")}) naturally into Maya & Devon's new sentences so each day builds seamlessly on what came before!`
    : ""
}

Design 12 tightly structured, UNHURRIED beats following the authentic Pimsleur arc:
1. "narrator_intro" (pauseSeconds: 0, speakerLabel: "Coach"): Warm 1-2 sentence setup: "${
    isFirst
      ? "Listen to this quick conversation between Maya and Devon. Don't worry if some of the technical phrases sound new—take your time, and by the end of this lesson you'll speak them comfortably."
      : "Let's pick up right where Maya and Devon left off, adding three new building phrases while keeping earlier words alive in new sentences."
  }"
2–5. FOUR "conversation_listen" beats (pauseSeconds: 0, alternating speakerLabel "Maya" and "Devon"): A natural, human 4-line workplace conversation (with contractions, realistic cadence, 1-2 short sentences each—NOT stiff paragraphs!) featuring this chapter's 3 building-block words naturally in context.
6. "building_word" (recallIntervalTag: "new", pauseSeconds: 8, shadowSeconds: 5, speakerLabel: "Coach"): Introduce building word #1 with plain-English intuition and end-to-start "backchainSteps". Invite the learner to say the full phrase aloud after back-chaining.
7. "sentence_variation" (recallIntervalTag: "25s_recall", pauseSeconds: 11, shadowSeconds: 6, speakerLabel: "Coach"): ~25 seconds later, immediately re-elicit building word #1 inside a brand-new, short everyday workplace sentence.
8. "building_word" (recallIntervalTag: "new", pauseSeconds: 8, shadowSeconds: 5, speakerLabel: "Coach"): Introduce building word #2 with plain-English intuition and end-to-start "backchainSteps".
9. "sentence_variation" (recallIntervalTag: "2m_recall", pauseSeconds: 12, shadowSeconds: 7, speakerLabel: "Coach"): ~2 minutes later, combine building word #1 AND building word #2 inside a fresh conversational sentence (active anticipation—don't read the answer before the pause!).
10. "guided_reply" (recallIntervalTag: "2m_recall", pauseSeconds: 14, shadowSeconds: 7, speakerLabel: "Coach"): Include a "partnerLine" spoken by Maya (natural question/comment), then Coach prompts ("How would you answer Maya naturally using...?"), pause generously for the learner to reply aloud, then Devon delivers the smooth modelAnswer to compare & shadow.
11. "spiral_conversation" (recallIntervalTag: "${params.spiralReviewTerms.length > 0 ? "prior_day" : "10m_spiral"}", pauseSeconds: 14, shadowSeconds: 7, speakerLabel: "Coach"): Maya asks a follow-up connecting earlier language (carried-over phrase if available, else building word #3) with today's conversation; learner answers naturally aloud before Devon models it.
12. "finale_reenactment" (recallIntervalTag: "10m_spiral", pauseSeconds: 16, shadowSeconds: 8, speakerLabel: "Coach"): ${
    isFinal
      ? "Grand Finale! Maya delivers her real opening question from earlier, and the learner answers smoothly in full conversational flow using all the building words together!"
      : "Chapter Wrap! Maya asks a natural follow-up combining this chapter's building phrases, and the learner replies smoothly to bridge into the next chapter."
  }

ALSO generate a "studyBooklet" (2 short Read-Aloud items, just like Pimsleur's decoupled Reading Booklet):
- Item 1: The full 4-line natural conversation between Maya & Devon so the user can read it aloud smoothly and tap to hear cadence.
- Item 2: A short realistic Slack message or quick hallway read-aloud passage using ONLY this chapter's building words + earlier carried-over words (zero unexplained jargon!).

Keep ALL spoken text natural, conversational, and pleasant to hear read aloud (use contractions like "we're", "don't", "that's"; avoid raw markdown, bullets, or stiff academic prose).

Return ONLY valid JSON:
{
  "chapterNumber": ${params.chapterNumber},
  "totalChapters": ${params.totalChapters},
  "dayNumber": ${params.dayNumber},
  "title": "Short conversational chapter title (3-6 words)",
  "storylineSetting": "1-sentence setting (e.g. 'Hallway sync with Maya before the client architecture walkthrough')",
  "estimatedMinutes": 5,
  "buildingWords": [
    {
      "phrase": "Exact building-block word or short phrase",
      "laymanMeaning": "Simple everyday meaning (4-10 words)",
      "pronunciationTip": "Optional phonetic cue or empty string"
    }
  ],
  "carriedOverWords": ["Earlier terms recycled in this chapter"],
  "beats": [
    {
      "id": "ch${params.chapterNumber}-b1",
      "kind": "narrator_intro" | "conversation_listen" | "building_word" | "sentence_variation" | "guided_reply" | "spiral_conversation" | "finale_reenactment",
      "speakerLabel": "Coach" | "Maya" | "Devon",
      "spokenPrompt": "Spoken instruction or conversation line",
      "partnerLine": "Optional natural line spoken by Maya right before the learner's turn",
      "laymanCue": "Optional plain-English intent cue",
      "backchainSteps": ["Optional end-to-start chunks for building_word beats"],
      "recallIntervalTag": "new" | "25s_recall" | "2m_recall" | "10m_spiral" | "prior_day",
      "pauseSeconds": 0,
      "modelAnswer": "Natural spoken phrase/reply revealed after the pause (empty string if pauseSeconds is 0)",
      "shadowSeconds": 6,
      "buildingWords": ["phrase1"],
      "coachingNote": "Short conversational nuance tip"
    }
  ],
  "studyBooklet": [
    {
      "id": "sb-${params.chapterNumber}-1",
      "title": "Read-Aloud Conversation: ...",
      "format": "Conversation Excerpt",
      "lines": [
        { "speaker": "Maya", "text": "...", "highlightedWords": ["phrase1"] },
        { "speaker": "Devon", "text": "...", "highlightedWords": ["phrase1", "phrase2"] }
      ],
      "plainEnglishGist": "What they are casually agreeing on in plain English"
    }
  ]
}`;

  const userPrompt = `Course: ${params.courseTitle} (${params.courseDomain})
Day ${params.dayNumber} · Chapter ${params.chapterNumber} of ${params.totalChapters}
Learner Persona: ${params.targetPersona} talking naturally with ${params.targetAudience}

Unit Context:
${JSON.stringify(params.focusUnits)}

3 Building-Block Terms to Introduce & Repeat Across Sentences:
${JSON.stringify(params.focusTerms.slice(0, 3))}

Carried-Over Terms from Earlier Days/Chapters to Weave Naturally Into New Sentences (prioritized by memory decay):
${JSON.stringify(params.spiralReviewTerms.slice(0, 4))}`;

  const aiResult = await callStructuredAi<PimsleurChapter>({
    systemPrompt,
    userPrompt,
    apiKeyOverride: params.apiKeyOverride,
    preferredModel: params.preferredModel,
  });

  if (aiResult && Array.isArray(aiResult.beats) && aiResult.beats.length > 0) {
    // Ensure building_word beats with multi-word phrases always have valid end-to-start backchainSteps
    const normalizedBeats = aiResult.beats.map((beat) => {
      if (beat.kind === "building_word") {
        const hasValidBackchain =
          Array.isArray(beat.backchainSteps) && beat.backchainSteps.length >= 2;
        const phrase = beat.modelAnswer || beat.buildingWords?.[0] || "";
        const generated = hasValidBackchain
          ? beat.backchainSteps
          : buildEndToStartBackchain(phrase);
        return {
          ...beat,
          backchainSteps: generated && generated.length >= 2 ? generated : undefined,
          recallIntervalTag: beat.recallIntervalTag ?? "new",
        };
      }
      return beat;
    });

    return {
      ...aiResult,
      chapterNumber: params.chapterNumber,
      totalChapters: params.totalChapters,
      dayNumber: params.dayNumber,
      estimatedMinutes: aiResult.estimatedMinutes || 5,
      buildingWords: Array.isArray(aiResult.buildingWords)
        ? aiResult.buildingWords
        : params.focusTerms.slice(0, 3).map((t) => ({
            phrase: t.term,
            laymanMeaning: t.laymanEquivalent,
          })),
      carriedOverWords: Array.isArray(aiResult.carriedOverWords)
        ? aiResult.carriedOverWords
        : params.spiralReviewTerms.map((t) => t.term),
      beats: normalizedBeats,
      studyBooklet: Array.isArray(aiResult.studyBooklet)
        ? aiResult.studyBooklet
        : [],
    };
  }

  return buildFallbackConversationChapter(params);
}

function buildFallbackConversationChapter(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
  dayNumber: number;
  chapterNumber: number;
  totalChapters: number;
  focusUnits: Array<{ title: string; summary: string; sourceExcerpt: string }>;
  focusTerms: Array<{
    term: string;
    laymanEquivalent: string;
    technicalDefinition: string;
    proUsageExample: string;
  }>;
  spiralReviewTerms: Array<{
    term: string;
    laymanEquivalent: string;
    proUsageExample: string;
  }>;
}): PimsleurChapter {
  const unit = params.focusUnits[0] ?? {
    title: params.courseTitle,
    summary: `Natural workplace fluency for ${params.courseTitle}.`,
    sourceExcerpt: "",
  };
  const t0 = params.focusTerms[0] ?? {
    term: unit.title,
    laymanEquivalent: "how this holds together",
    technicalDefinition: unit.summary,
    proUsageExample: `We handle that cleanly with ${unit.title} so nothing breaks unexpectedly.`,
  };
  const t1 = params.focusTerms[1] ?? t0;
  const t2 = params.focusTerms[2] ?? t1;
  const carried = params.spiralReviewTerms[0];

  const setting = `Quick coffee sync with Maya before the ${unit.title} review`;
  const dialogue1 = `Hey Devon, before we walk into the room—how should I explain ${t0.laymanEquivalent.toLowerCase()} without sounding too hand-wavy?`;
  const dialogue2 = `Keep it super simple: just tell them we rely on ${t0.term}. That immediately signals we designed for it properly.`;
  const dialogue3 = `Got it. And what if they ask about ${t1.laymanEquivalent.toLowerCase()}?`;
  const dialogue4 = carried
    ? `Then tie it right into ${t1.term}—just like how we already use ${carried.term} to keep the whole flow predictable.`
    : `Then mention ${t1.term}—and if they dig deeper, connect it to ${t2.term} so they see the full picture.`;

  const bc0 = buildEndToStartBackchain(t0.term);
  const bc1 = buildEndToStartBackchain(t1.term);

  const beats: PimsleurBeat[] = [
    {
      id: `ch${params.chapterNumber}-b1`,
      kind: "narrator_intro",
      speakerLabel: "Coach",
      spokenPrompt: `Day ${params.dayNumber}, Chapter ${params.chapterNumber}. Listen to a short, natural conversation between Maya and Devon right before a team sync. Take your time—don't memorize anything yet, just absorb the rhythm.`,
      pauseSeconds: 0,
      buildingWords: [t0.term, t1.term],
      coachingNote: setting,
    },
    {
      id: `ch${params.chapterNumber}-b2`,
      kind: "conversation_listen",
      speakerLabel: "Maya",
      spokenPrompt: dialogue1,
      pauseSeconds: 0,
      buildingWords: [t0.term],
      coachingNote: "Notice how Maya asks the question in everyday plain English.",
    },
    {
      id: `ch${params.chapterNumber}-b3`,
      kind: "conversation_listen",
      speakerLabel: "Devon",
      spokenPrompt: dialogue2,
      pauseSeconds: 0,
      buildingWords: [t0.term],
      coachingNote: `Devon introduces "${t0.term}" naturally without sounding stiff.`,
    },
    {
      id: `ch${params.chapterNumber}-b4`,
      kind: "conversation_listen",
      speakerLabel: "Maya",
      spokenPrompt: dialogue3,
      pauseSeconds: 0,
      buildingWords: [t1.term],
    },
    {
      id: `ch${params.chapterNumber}-b5`,
      kind: "conversation_listen",
      speakerLabel: "Devon",
      spokenPrompt: dialogue4,
      pauseSeconds: 0,
      buildingWords: carried ? [t1.term, carried.term] : [t1.term, t2.term],
    },
    {
      id: `ch${params.chapterNumber}-b6`,
      kind: "building_word",
      speakerLabel: "Coach",
      spokenPrompt: `Let's build our first core phrase from the end backwards—classic Pimsleur cadence. When you mean "${t0.laymanEquivalent}", the natural phrase is "${t0.term}". Repeat each chunk, then say the full phrase aloud.`,
      laymanCue: t0.laymanEquivalent,
      backchainSteps: bc0.length >= 2 ? bc0 : undefined,
      recallIntervalTag: "new",
      pauseSeconds: 8,
      modelAnswer: t0.term,
      shadowSeconds: 5,
      buildingWords: [t0.term],
      coachingNote: "Building from the last word backwards locks in natural English cadence.",
    },
    {
      id: `ch${params.chapterNumber}-b7`,
      kind: "sentence_variation",
      speakerLabel: "Coach",
      spokenPrompt: `Now let's put "${t0.term}" into a short, natural sentence you'd say in a meeting: "We rely on ${t0.term} here." Take your time and say that aloud smoothly.`,
      laymanCue: `Say naturally that we rely on ${t0.term}`,
      recallIntervalTag: "25s_recall",
      pauseSeconds: 11,
      modelAnswer: `We rely on ${t0.term} here.`,
      shadowSeconds: 6,
      buildingWords: [t0.term],
      coachingNote: "25-second graduated recall: short conversational sentences stick fast.",
    },
    {
      id: `ch${params.chapterNumber}-b8`,
      kind: "building_word",
      speakerLabel: "Coach",
      spokenPrompt: `Now let's bring in our second building phrase. For "${t1.laymanEquivalent}", you'll say "${t1.term}". Follow the back-chain from the end, then say "${t1.term}" aloud.`,
      laymanCue: t1.laymanEquivalent,
      backchainSteps: bc1.length >= 2 ? bc1 : undefined,
      recallIntervalTag: "new",
      pauseSeconds: 8,
      modelAnswer: t1.term,
      shadowSeconds: 5,
      buildingWords: [t1.term],
    },
    {
      id: `ch${params.chapterNumber}-b9`,
      kind: "sentence_variation",
      speakerLabel: "Coach",
      spokenPrompt: `Let's pull both building phrases together in a brand-new sentence. How would you tell a teammate that we pair ${t0.term} with ${t1.term} so things stay predictable?`,
      laymanCue: `Pair "${t0.term}" and "${t1.term}" in one natural sentence`,
      recallIntervalTag: "2m_recall",
      pauseSeconds: 13,
      modelAnswer: `We pair ${t0.term} with ${t1.term} so the system stays predictable under pressure.`,
      shadowSeconds: 7,
      buildingWords: [t0.term, t1.term],
      coachingNote: "2-minute graduated recall: reusing both building words in a fresh sentence.",
    },
    {
      id: `ch${params.chapterNumber}-b10`,
      kind: "guided_reply",
      speakerLabel: "Coach",
      partnerLine: `Wait—so if something hiccups in production, how do we keep from breaking things?`,
      spokenPrompt: `Maya just asked you a real question. Take a breath and reply naturally as Devon using "${t0.term}".`,
      laymanCue: `Answer Maya naturally using "${t0.term}"`,
      recallIntervalTag: "2m_recall",
      pauseSeconds: 14,
      modelAnswer: t0.proUsageExample,
      shadowSeconds: 7,
      buildingWords: [t0.term],
      coachingNote: "Anticipation principle: forming the reply aloud before hearing Devon locks it in.",
    },
    ...(carried
      ? [
          {
            id: `ch${params.chapterNumber}-b11`,
            kind: "spiral_conversation" as const,
            speakerLabel: "Coach",
            partnerLine: `And how does that connect to what we talked about earlier with ${carried.laymanEquivalent.toLowerCase()}?`,
            spokenPrompt: `Remember "${carried.term}" from earlier? Connect "${carried.term}" with today's phrase "${t1.term}" in one smooth reply.`,
            laymanCue: `Blend earlier phrase "${carried.term}" with "${t1.term}"`,
            recallIntervalTag: "prior_day" as const,
            pauseSeconds: 15,
            modelAnswer: `They work hand in hand—${carried.term} gives us the foundation, and ${t1.term} keeps the flow resilient when traffic spikes.`,
            shadowSeconds: 8,
            buildingWords: [carried.term, t1.term],
            coachingNote: "Cross-day spiral recall: reviving fading terms right before they decay.",
          },
        ]
      : []),
    {
      id: `ch${params.chapterNumber}-b12`,
      kind: "finale_reenactment",
      speakerLabel: "Coach",
      partnerLine: dialogue1,
      spokenPrompt: `Finale! You're back in the opening conversation with Maya. Take your time and answer her naturally in your own words using "${t0.term}" and "${t1.term}".`,
      laymanCue: `Play Devon's part naturally using ${t0.term} and ${t1.term}`,
      recallIntervalTag: "10m_spiral",
      pauseSeconds: 16,
      modelAnswer: `${dialogue2} And if they ask follow-ups, we also lean on ${t1.term}.`,
      shadowSeconds: 8,
      buildingWords: [t0.term, t1.term],
      coachingNote: "Notice how effortless that opening conversation feels compared to 5 minutes ago!",
    },
  ];

  return {
    chapterNumber: params.chapterNumber,
    totalChapters: params.totalChapters,
    dayNumber: params.dayNumber,
    title: unit.title,
    storylineSetting: setting,
    estimatedMinutes: 5,
    buildingWords: [
      { phrase: t0.term, laymanMeaning: t0.laymanEquivalent },
      ...(t1.term !== t0.term
        ? [{ phrase: t1.term, laymanMeaning: t1.laymanEquivalent }]
        : []),
      ...(t2.term !== t1.term && t2.term !== t0.term
        ? [{ phrase: t2.term, laymanMeaning: t2.laymanEquivalent }]
        : []),
    ],
    carriedOverWords: params.spiralReviewTerms.map((t) => t.term),
    beats,
    studyBooklet: [
      {
        id: `sb-${params.chapterNumber}-1`,
        title: `Dialogue Transcript: ${unit.title}`,
        format: "Conversation Excerpt",
        lines: [
          { speaker: "Maya", text: dialogue1, highlightedWords: [] },
          { speaker: "Devon", text: dialogue2, highlightedWords: [t0.term] },
          { speaker: "Maya", text: dialogue3, highlightedWords: [] },
          {
            speaker: "Devon",
            text: dialogue4,
            highlightedWords: carried ? [t1.term, carried.term] : [t1.term, t2.term],
          },
        ],
        plainEnglishGist: `Maya wants a simple, credible way to explain ${t0.laymanEquivalent.toLowerCase()} and ${t1.laymanEquivalent.toLowerCase()} before a meeting, and Devon shows her the exact phrases that land well.`,
      },
      {
        id: `sb-${params.chapterNumber}-2`,
        title: "Read-Aloud Slack Follow-Up",
        format: "Slack Thread",
        lines: [
          {
            speaker: "Devon (Read aloud smoothly)",
            text: `Quick recap from our sync: ${t0.proUsageExample} On top of that, ${t1.proUsageExample}`,
            highlightedWords: [t0.term, t1.term],
          },
        ],
        plainEnglishGist:
          "Read this short Slack update aloud twice to practice saying the building-block phrases at natural conversational speed.",
      },
    ],
  };
}
