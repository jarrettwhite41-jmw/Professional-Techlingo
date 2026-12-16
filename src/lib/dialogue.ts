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
      ? "Be sharp, skeptical, and direct—challenge vague claims immediately like a top-tier bar-raiser or demanding executive."
      : params.pressure === "realistic"
        ? "Be natural, professional, and constructively probing—ask realistic workplace follow-ups."
        : "Be encouraging and collaborative while still nudging the user toward crisp technical phrasing.";

  const systemPrompt = `You design hyper-realistic workplace and technical interview dialogue simulations for Professional-Techlingo.
Ground the scenario deeply in the learner's actual course material and lexicon so they practice speaking fluently using the exact technical concepts they are studying.
Tone / Pressure: ${pressureGuidance}

Return ONLY valid JSON matching this exact shape:
{
  "title": "Concise scenario title (5-9 words)",
  "setting": "Specific workplace or interview setting",
  "yourRole": "Learner's role in the conversation",
  "partnerRole": "AI partner's exact title/role",
  "partnerName": "Realistic first name (e.g. Elena, Marcus, Priya, David)",
  "objective": "Clear 1-2 sentence goal for what the learner should communicate convincingly",
  "targetTerms": ["5 to 7 exact domain terms from the course lexicon to deploy naturally"],
  "openingLine": "Natural, realistic spoken opening line (2-3 sentences) from the partner kicking off the conversation",
  "recommendedTurns": ${preset.targetTurns},
  "starterHints": [
    "A strong 1-sentence opening line the learner could say if stuck",
    "A second crisp phrasing option using key terminology"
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

  const terms = params.lexiconTerms.slice(0, 5).map((t) => t.term);
  return {
    title: `${preset.label}: ${params.courseDomain}`,
    setting: `${preset.label} (${params.courseTitle})`,
    yourRole: params.targetPersona || preset.yourDefaultRole,
    partnerRole: preset.partnerRole,
    partnerName: "Alex",
    objective:
      params.customContext?.trim() ||
      `Communicate clearly and persuasively about ${params.courseTitle} using precise technical language.`,
    targetTerms: terms.length ? terms : [params.courseDomain],
    openingLine:
      params.mode === "standup"
        ? `Morning! Give me the 30-second update on our ${params.courseDomain} work—what's the current architectural status and where's the biggest risk today?`
        : params.mode === "tech_interview"
          ? `Thanks for joining today. Let's dive right in: walk me through how you would architect a production solution around ${terms[0] || params.courseDomain}, and what trade-offs you'd watch first.`
          : `Appreciate you making time. Before we sign off on the ${params.courseTitle} approach, walk me through how this actually works under the hood and why we should trust it in production.`,
    recommendedTurns: preset.targetTurns,
    starterHints: [
      `At a high level, our approach centers on ${terms.slice(0, 2).join(" and ") || params.courseDomain} so we eliminate ambiguity and keep operations resilient.`,
      `The key trade-off here is balancing immediate velocity against ${terms[2] || "long-term reliability"}—let me break down how we handle that.`,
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
      ? "Push back crisply on any hand-wavy or layman wording, ask tough edge-case or trade-off follow-ups, and keep replies realistic and punchy (2-3 spoken sentences)."
      : params.pressure === "realistic"
        ? "Respond naturally like a sharp colleague or interviewer—acknowledge what made sense and probe the next logical detail (2-3 spoken sentences)."
        : "Keep the tone supportive and conversational while asking a helpful follow-up that invites stronger technical vocabulary (2-3 spoken sentences).";

  const systemPrompt = `You play TWO roles for Professional-Techlingo's Dialogue & Interview Lab:
1. ${params.brief.partnerName} (${params.brief.partnerRole}) in "${params.brief.setting}". ${pressureInstruction}
2. An Executive & Technical Communication Coach scoring the learner's latest response.

Conversation Objective: ${params.brief.objective}
Target Terms to listen for: ${JSON.stringify(params.brief.targetTerms)}
Current User Turn: ${userTurnNumber} of ~${params.brief.recommendedTurns}.
${
  shouldConsiderWrap
    ? "This is the final turn—deliver a natural closing remark wrapping up the meeting/interview and set isComplete: true."
    : "Keep the conversation moving naturally with a sharp follow-up question and set isComplete: false."
}

Return ONLY valid JSON:
{
  "partnerReply": "2-3 natural spoken sentences from ${params.brief.partnerName}",
  "isComplete": ${shouldConsiderWrap ? "true" : "false"},
  "nextHint": "A crisp 1-sentence suggested reply or angle the learner could use for the NEXT turn (empty string if isComplete is true)",
  "coaching": {
    "scores": {
      "technicalAccuracy": 84,
      "terminologyPrecision": 80,
      "executiveFluency": 82,
      "overall": 82
    },
    "passed": true,
    "summaryFeedback": "1-2 sharp sentences: what sounded credible + 1 concrete improvement",
    "phraseUpgrades": [
      {
        "userPhrase": "exact casual phrase from the user's turn",
        "proReplacement": "crisp executive/technical replacement",
        "reason": "brief reason why it lands stronger"
      }
    ],
    "upgradedProVersion": "Rewrite the user's own response into how a top-1% ${params.brief.yourRole} would say it aloud.",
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
