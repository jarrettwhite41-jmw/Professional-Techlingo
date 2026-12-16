import { callStructuredAi, type AiKeyOverrides } from "./ai";

export type PimsleurBeatKind =
  | "narrator_intro"
  | "conversation_listen"
  | "building_word"
  | "sentence_variation"
  | "guided_reply"
  | "spiral_conversation"
  | "finale_reenactment";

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
  /** Seconds of silence for the learner to speak aloud (0 for pure listening beats) */
  pauseSeconds: number;
  /** Natural spoken response revealed & spoken after the pause */
  modelAnswer?: string;
  /** Short shadow-and-repeat pause after hearing the model answer */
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
  /** The 3-4 core building-block words/phrases slowly mastered in this chapter */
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

  const systemPrompt = `You are a master Pimsleur-method language designer for Professional-Techlingo.
Treat technical & professional fluency EXACTLY like teaching someone to speak Spanish fluently through Pimsleur:
- NEVER read textbook definitions or isolated quiz questions!
- Instead, the ENTIRE 5-minute chapter is ONE continuous, natural workplace conversation between two colleagues—Maya (a curious colleague/stakeholder) and Devon (a fluent ${params.targetPersona})—guided by a warm, calm Coach voice.
- Focus on ONLY 3 crucial "building-block" words/phrases in this chapter, and repeat those exact words organically inside 5–6 DIFFERENT natural everyday sentences so the learner absorbs how they sound in real speech!
- Start SMALL (2–4 word building phrases) → expand into short natural sentences → expand into flowing back-and-forth replies inside the actual conversation!
${
  params.spiralReviewTerms.length > 0
    ? `- CUMULATIVE LANGUAGE RULE: Weave at least 2 words from earlier chapters/days (${params.spiralReviewTerms
        .map((t) => t.term)
        .join(", ")}) naturally into Maya & Devon's new sentences so each chapter builds on top of what came before!`
    : ""
}

Design 12 tightly paced beats following the authentic Pimsleur arc:
1. "narrator_intro" (pauseSeconds: 0, speakerLabel: "Coach"): Warm 1-2 sentence setup: "${
    isFirst
      ? "Listen to this quick conversation between Maya and Devon. Don't worry if some of the technical phrases sound new—by the end of this lesson you'll speak them effortlessly."
      : "Let's pick up right where Maya and Devon left off, adding three new building phrases while keeping what you just learned active."
  }"
2–5. FOUR "conversation_listen" beats (pauseSeconds: 0, alternating speakerLabel "Maya" and "Devon"): A natural, human 4-line workplace conversation (with contractions, realistic cadence, 1-2 short sentences each—NOT stiff paragraphs!) featuring this chapter's 3 building-block words naturally in context.
6–7. TWO "building_word" beats (pauseSeconds: 5, shadowSeconds: 3, speakerLabel: "Coach"): Isolate building word #1 and #2. Give the plain-English intuition in 1 short sentence, model the short phrase (e.g. "at the Ontology layer"), and invite the learner to say it aloud.
8–9. TWO "sentence_variation" beats (pauseSeconds: 7, shadowSeconds: 4, speakerLabel: "Coach"): Reuse those EXACT same building words inside DIFFERENT everyday workplace sentences (expanding slowly from short phrase → full natural sentence!).
10–11. TWO "guided_reply" or "spiral_conversation" beats (pauseSeconds: 8, shadowSeconds: 4, speakerLabel: "Coach"): Include a "partnerLine" spoken by Maya (natural question/comment), then Coach prompts ("How would you reply naturally using...?"), pause for the learner to answer Maya directly, then Devon delivers the smooth modelAnswer to compare & shadow!
12. "finale_reenactment" (pauseSeconds: 9, shadowSeconds: 5, speakerLabel: "Coach"): ${
    isFinal
      ? "Grand Finale! Maya delivers her real opening question from earlier, and the learner answers smoothly in full conversational flow using all the building words together!"
      : "Chapter Wrap! Maya asks a natural follow-up combining this chapter's building phrases, and the learner replies smoothly to bridge into the next chapter."
  }

ALSO generate a "studyBooklet" (2 short Read-Aloud items, just like Pimsleur's Reading Booklet):
- Item 1: The full 4-line natural conversation between Maya & Devon so the user can read it aloud smoothly and tap to hear it.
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
      "partnerLine": "Optional natural line spoken by Maya right before the learner's turn (for guided_reply / spiral_conversation / finale_reenactment)",
      "laymanCue": "Optional plain-English intent cue",
      "pauseSeconds": 0,
      "modelAnswer": "Natural spoken phrase/reply revealed after the pause (empty string if pauseSeconds is 0)",
      "shadowSeconds": 4,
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

Carried-Over Terms from Earlier Days/Chapters to Weave Naturally Into New Sentences:
${JSON.stringify(params.spiralReviewTerms.slice(0, 4))}`;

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

  const beats: PimsleurBeat[] = [
    {
      id: `ch${params.chapterNumber}-b1`,
      kind: "narrator_intro",
      speakerLabel: "Coach",
      spokenPrompt: `Day ${params.dayNumber}, Chapter ${params.chapterNumber}. Listen to a short, natural conversation between Maya and Devon right before a team sync. Don't try to memorize anything yet—just absorb the rhythm.`,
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
      spokenPrompt: `Let's start with the first building block. When you mean "${t0.laymanEquivalent}", the natural phrase is "${t0.term}". Say "${t0.term}" aloud after the chime.`,
      laymanCue: t0.laymanEquivalent,
      pauseSeconds: 5,
      modelAnswer: t0.term,
      shadowSeconds: 3,
      buildingWords: [t0.term],
      coachingNote: "Start with just the crisp core phrase.",
    },
    {
      id: `ch${params.chapterNumber}-b7`,
      kind: "sentence_variation",
      speakerLabel: "Coach",
      spokenPrompt: `Now put "${t0.term}" into a short, natural sentence you'd say in a meeting: "We rely on ${t0.term} here." Try saying that smoothly.`,
      laymanCue: `Say naturally that we rely on ${t0.term}`,
      pauseSeconds: 6,
      modelAnswer: `We rely on ${t0.term} here.`,
      shadowSeconds: 3,
      buildingWords: [t0.term],
      coachingNote: "Short, conversational sentences stick much faster than long definitions.",
    },
    {
      id: `ch${params.chapterNumber}-b8`,
      kind: "building_word",
      speakerLabel: "Coach",
      spokenPrompt: `Now let's bring in our second building word. For "${t1.laymanEquivalent}", you'll say "${t1.term}". Listen and repeat: "${t1.term}".`,
      laymanCue: t1.laymanEquivalent,
      pauseSeconds: 5,
      modelAnswer: t1.term,
      shadowSeconds: 3,
      buildingWords: [t1.term],
    },
    {
      id: `ch${params.chapterNumber}-b9`,
      kind: "sentence_variation",
      speakerLabel: "Coach",
      spokenPrompt: `Let's hear "${t0.term}" and "${t1.term}" together in a brand-new sentence. How would you tell a teammate that we pair ${t0.term} with ${t1.term} so things stay reliable?`,
      laymanCue: `Pair "${t0.term}" and "${t1.term}" in one natural sentence`,
      pauseSeconds: 7,
      modelAnswer: `We pair ${t0.term} with ${t1.term} so the system stays predictable under pressure.`,
      shadowSeconds: 4,
      buildingWords: [t0.term, t1.term],
      coachingNote: "Repeating the same building words in a new sentence cements fluency.",
    },
    {
      id: `ch${params.chapterNumber}-b10`,
      kind: "guided_reply",
      speakerLabel: "Coach",
      partnerLine: `Wait—so if something hiccups in production, how do we keep from breaking things?`,
      spokenPrompt: `Maya just asked you a real question. Reply naturally as Devon using "${t0.term}".`,
      laymanCue: `Answer Maya naturally using "${t0.term}"`,
      pauseSeconds: 8,
      modelAnswer: t0.proUsageExample,
      shadowSeconds: 4,
      buildingWords: [t0.term],
      coachingNote: "Speak directly to Maya as if you're standing in the hallway.",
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
            pauseSeconds: 8,
            modelAnswer: `They work hand in hand—${carried.term} gives us the foundation, and ${t1.term} keeps the flow resilient when traffic spikes.`,
            shadowSeconds: 4,
            buildingWords: [carried.term, t1.term],
            coachingNote: "Cumulative recall: weaving earlier language naturally into today's conversation.",
          },
        ]
      : []),
    {
      id: `ch${params.chapterNumber}-b12`,
      kind: "finale_reenactment",
      speakerLabel: "Coach",
      partnerLine: dialogue1,
      spokenPrompt: `Finale! You're back in the opening conversation with Maya. Answer her naturally in your own words using "${t0.term}" and "${t1.term}".`,
      laymanCue: `Play Devon's part naturally using ${t0.term} and ${t1.term}`,
      pauseSeconds: 9,
      modelAnswer: `${dialogue2} And if they ask follow-ups, we also lean on ${t1.term}.`,
      shadowSeconds: 5,
      buildingWords: [t0.term, t1.term],
      coachingNote: "Notice how effortless that same conversation feels compared to 5 minutes ago!",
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
