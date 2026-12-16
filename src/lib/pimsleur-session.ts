import { callStructuredAi, type AiKeyOverrides } from "./ai";

export type PimsleurBeatKind =
  | "narrator_intro"
  | "dialogue"
  | "backchain_repeat"
  | "recall_prompt"
  | "spiral_review";

export interface PimsleurBeat {
  id: string;
  kind: PimsleurBeatKind;
  speakerLabel: string;
  /** Spoken setup/prompt delivered by the narrator or dialogue speaker */
  spokenPrompt: string;
  /** Optional layman phrasing cue to avoid / translate from */
  laymanCue?: string;
  /** Seconds of silence for the learner to speak aloud (0 for pure listening beats) */
  pauseSeconds: number;
  /** Optional model executive phrasing revealed & spoken after the pause */
  modelAnswer?: string;
  /** Short shadow-and-repeat pause after hearing the model answer */
  shadowSeconds?: number;
  /** Highlighted target terms covered in this beat */
  targetTerms: string[];
  /** Concise coaching note visible in follow-along transcript */
  coachingNote?: string;
}

export interface PimsleurChapter {
  chapterNumber: number;
  totalChapters: number;
  title: string;
  estimatedMinutes: number;
  focusTerms: string[];
  beats: PimsleurBeat[];
}

export async function generatePimsleurChapter(params: {
  courseTitle: string;
  courseDomain: string;
  targetPersona: string;
  targetAudience: string;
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

  const systemPrompt = `You are a master Pimsleur-method audio curriculum producer for Professional-Techlingo.
Create Chapter ${params.chapterNumber} of ${params.totalChapters} (~5 minutes of spoken listen-pause-repeat-follow-along audio) designed to upgrade a learner from layman intuition to natural, executive-ready spoken fluency as a ${params.targetPersona} addressing ${params.targetAudience}.

Follow the authentic Pimsleur cadence across 10 to 12 tightly paced beats:
1. ${
    isFirst
      ? "narrator_intro: Warm spoken welcome introducing this 5-minute chapter and the real workplace context."
      : "narrator_intro: Smooth transition into Chapter " +
        params.chapterNumber +
        ", linking back to earlier concepts."
  }
2. Two "dialogue" beats (pauseSeconds: 0): Let the learner listen to a crisp 2-turn realistic workplace exchange (Stakeholder asks a question → Expert answers naturally using the target terminology).
3. Three "backchain_repeat" beats (pauseSeconds: 5, shadowSeconds: 4): Break down 2–3 core technical terms. Explain the plain-English meaning briefly, model the exact professional term and a short phrase, and prompt "Listen and repeat aloud."
4. Three to four "recall_prompt" beats (pauseSeconds: 7 to 9, shadowSeconds: 4): Give a realistic workplace cue ("Imagine a client asks... How do you say that professionally without saying '...'?"), leave silence for the learner to speak aloud, then deliver the crisp modelAnswer to compare and shadow.
5. ${
    params.spiralReviewTerms.length > 0
      ? "Two 'spiral_review' beats (pauseSeconds: 8, shadowSeconds: 4): Explicitly recall terms from earlier chapters in a brand-new scenario (Pimsleur graduated interval recall!)."
      : "One synthesis 'recall_prompt' beat (pauseSeconds: 9, shadowSeconds: 5): Combine the chapter's terms into one confident 2-sentence executive summary."
  }
${
  isFinal
    ? "End with a celebratory closing synthesis beat where the learner delivers a confident full-picture explanation effortlessly."
    : ""
}

Keep every spokenPrompt and modelAnswer natural, conversational, and pleasant to hear read aloud via TTS (avoid raw markdown symbols, bullets, or awkward punctuation).

Return ONLY valid JSON:
{
  "chapterNumber": ${params.chapterNumber},
  "totalChapters": ${params.totalChapters},
  "title": "Crisp chapter title (3-6 words)",
  "estimatedMinutes": 5,
  "focusTerms": ["term1", "term2", "term3"],
  "beats": [
    {
      "id": "ch${params.chapterNumber}-b1",
      "kind": "narrator_intro" | "dialogue" | "backchain_repeat" | "recall_prompt" | "spiral_review",
      "speakerLabel": "Narrator" | "Stakeholder" | "Expert",
      "spokenPrompt": "Exact spoken script to read aloud before any pause",
      "laymanCue": "Optional casual phrase to avoid or upgrade",
      "pauseSeconds": 0,
      "modelAnswer": "Optional crisp professional phrasing spoken AFTER the pause (omit or empty string if pauseSeconds is 0)",
      "shadowSeconds": 4,
      "targetTerms": ["term1"],
      "coachingNote": "Brief visual follow-along note explaining why this phrasing sounds authoritative"
    }
  ]
}`;

  const userPrompt = `Course: ${params.courseTitle} (${params.courseDomain})
Target Persona: ${params.targetPersona} → ${params.targetAudience}
Chapter: ${params.chapterNumber} of ${params.totalChapters}

Focus Material for This Chapter:
${JSON.stringify(params.focusUnits)}

Focus Lexicon Terms for This Chapter:
${JSON.stringify(params.focusTerms)}

Earlier Terms to Spiral-Review (Pimsleur Graduated Recall):
${JSON.stringify(params.spiralReviewTerms)}`;

  const aiResult = await callStructuredAi<PimsleurChapter>({
    systemPrompt,
    userPrompt,
    apiKeyOverride: params.apiKeyOverride,
    preferredModel: params.preferredModel,
  });

  if (aiResult && Array.isArray(aiResult.beats) && aiResult.beats.length > 0) {
    return {
      ...aiResult,
      chapterNumber: params.chapterNumber,
      totalChapters: params.totalChapters,
      estimatedMinutes: aiResult.estimatedMinutes || 5,
    };
  }

  return buildFallbackChapter(params);
}

function buildFallbackChapter(params: {
  courseTitle: string;
  targetPersona: string;
  targetAudience: string;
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
    summary: `Core professional fluency for ${params.courseTitle}.`,
    sourceExcerpt: "",
  };
  const terms = params.focusTerms;
  const t0 = terms[0] ?? {
    term: unit.title,
    laymanEquivalent: "how this works in simple terms",
    technicalDefinition: unit.summary,
    proUsageExample: `As a ${params.targetPersona}, we standardize on ${unit.title} to keep operations predictable.`,
  };
  const t1 = terms[1] ?? t0;
  const t2 = terms[2] ?? t1;

  const beats: PimsleurBeat[] = [
    {
      id: `ch${params.chapterNumber}-b1`,
      kind: "narrator_intro",
      speakerLabel: "Narrator",
      spokenPrompt: `Welcome to Chapter ${params.chapterNumber} of ${params.totalChapters} for ${params.courseTitle}. Relax, listen closely, and speak aloud whenever you hear the chime. First, listen to a brief exchange on ${unit.title}.`,
      pauseSeconds: 0,
      targetTerms: terms.slice(0, 3).map((t) => t.term),
      coachingNote: `Focus: ${unit.title}`,
    },
    {
      id: `ch${params.chapterNumber}-b2`,
      kind: "dialogue",
      speakerLabel: "Stakeholder",
      spokenPrompt: `Can you walk me through how we handle ${t0.laymanEquivalent.toLowerCase()} without introducing unnecessary risk?`,
      pauseSeconds: 0,
      targetTerms: [t0.term],
      coachingNote: "Notice the plain-English question from the stakeholder.",
    },
    {
      id: `ch${params.chapterNumber}-b3`,
      kind: "dialogue",
      speakerLabel: "Expert",
      spokenPrompt: t0.proUsageExample,
      pauseSeconds: 0,
      targetTerms: [t0.term],
      coachingNote: `Hear how cleanly "${t0.term}" elevates the register.`,
    },
    {
      id: `ch${params.chapterNumber}-b4`,
      kind: "backchain_repeat",
      speakerLabel: "Narrator",
      spokenPrompt: `Let's build that phrase step by step. The core technical term for "${t0.laymanEquivalent}" is "${t0.term}". Say that term aloud clearly after the chime.`,
      laymanCue: t0.laymanEquivalent,
      pauseSeconds: 5,
      modelAnswer: t0.term,
      shadowSeconds: 3,
      targetTerms: [t0.term],
      coachingNote: t0.technicalDefinition,
    },
    {
      id: `ch${params.chapterNumber}-b5`,
      kind: "backchain_repeat",
      speakerLabel: "Narrator",
      spokenPrompt: `Great. Now listen and repeat the full professional sentence using ${t0.term}: "${t0.proUsageExample}". Your turn after the chime.`,
      pauseSeconds: 7,
      modelAnswer: t0.proUsageExample,
      shadowSeconds: 4,
      targetTerms: [t0.term],
      coachingNote: "Focus on smooth cadence without filler words.",
    },
    {
      id: `ch${params.chapterNumber}-b6`,
      kind: "backchain_repeat",
      speakerLabel: "Narrator",
      spokenPrompt: `Next concept: when someone casually says "${t1.laymanEquivalent}", a ${params.targetPersona} says "${t1.term}". Repeat "${t1.term}" aloud.`,
      laymanCue: t1.laymanEquivalent,
      pauseSeconds: 5,
      modelAnswer: t1.term,
      shadowSeconds: 3,
      targetTerms: [t1.term],
      coachingNote: t1.technicalDefinition,
    },
    {
      id: `ch${params.chapterNumber}-b7`,
      kind: "recall_prompt",
      speakerLabel: "Narrator",
      spokenPrompt: `Now put it into practice. Imagine ${params.targetAudience} asks how we address "${t1.laymanEquivalent}". Give your upgraded professional response aloud.`,
      laymanCue: `Avoid saying: "${t1.laymanEquivalent}"`,
      pauseSeconds: 8,
      modelAnswer: t1.proUsageExample,
      shadowSeconds: 4,
      targetTerms: [t1.term],
      coachingNote: `Compare your answer to the model phrasing using ${t1.term}.`,
    },
    {
      id: `ch${params.chapterNumber}-b8`,
      kind: "recall_prompt",
      speakerLabel: "Narrator",
      spokenPrompt: `Let's test recall on "${t2.term}". How would you explain "${t2.laymanEquivalent}" in a design review or executive briefing? Speak aloud now.`,
      laymanCue: t2.laymanEquivalent,
      pauseSeconds: 8,
      modelAnswer: t2.proUsageExample,
      shadowSeconds: 4,
      targetTerms: [t2.term],
      coachingNote: t2.technicalDefinition,
    },
  ];

  if (params.spiralReviewTerms.length > 0) {
    const rev = params.spiralReviewTerms[0];
    beats.push({
      id: `ch${params.chapterNumber}-b9`,
      kind: "spiral_review",
      speakerLabel: "Narrator",
      spokenPrompt: `Graduated recall check from earlier in this session: do you still remember the professional way to say "${rev.laymanEquivalent}"? Try saying a full sentence aloud.`,
      laymanCue: rev.laymanEquivalent,
      pauseSeconds: 8,
      modelAnswer: rev.proUsageExample,
      shadowSeconds: 4,
      targetTerms: [rev.term],
      coachingNote: `Spiral recall cements "${rev.term}" into long-term active speech.`,
    });
  }

  beats.push({
    id: `ch${params.chapterNumber}-b10`,
    kind: "recall_prompt",
    speakerLabel: "Narrator",
    spokenPrompt: `Final chapter synthesis: combine ${t0.term} and ${t1.term} into a crisp 10-second explanation for ${params.targetAudience}. Go ahead after the chime.`,
    pauseSeconds: 9,
    modelAnswer: `${t0.proUsageExample} Furthermore, ${t1.proUsageExample}`,
    shadowSeconds: 5,
    targetTerms: Array.from(new Set([t0.term, t1.term])),
    coachingNote: "Shadow the full synthesis once more to lock in fluency.",
  });

  return {
    chapterNumber: params.chapterNumber,
    totalChapters: params.totalChapters,
    title: unit.title,
    estimatedMinutes: 5,
    focusTerms: Array.from(new Set([t0.term, t1.term, t2.term])),
    beats,
  };
}
