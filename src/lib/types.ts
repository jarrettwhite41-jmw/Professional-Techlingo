export type SourceType = "file" | "url" | "text" | "youtube";

export interface SourceChunk {
  index: number;
  sourceTitle: string;
  text: string;
}

export interface Stage1McqExercise {
  id: string;
  type: "mcq";
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  termRef?: string;
}

export interface Stage1TrueFalseExercise {
  id: string;
  type: "true_false";
  statement: string;
  isTrue: boolean;
  explanation: string;
  termRef?: string;
}

export interface Stage1Data {
  conceptBrief: {
    headline: string;
    plainEnglish: string;
    analogy: string;
    whyItMatters: string;
    keyTakeaways: string[];
  };
  exercises: Array<Stage1McqExercise | Stage1TrueFalseExercise>;
}

export interface Stage2TermMatchExercise {
  id: string;
  type: "term_match";
  prompt: string;
  pairs: Array<{
    layman: string;
    technical: string;
  }>;
}

export interface Stage2FillPrecisionExercise {
  id: string;
  type: "fill_precision";
  sentenceWithBlank: string;
  laymanHint: string;
  options: string[];
  correctOption: string;
  explanation: string;
  termRef?: string;
}

export interface Stage2LaymanToProExercise {
  id: string;
  type: "layman_to_pro";
  context: string;
  laymanPrompt: string;
  targetTerms: string[];
  sampleProAnswer: string;
  spokenRecommended?: boolean;
}

export type Stage2Exercise =
  | Stage2TermMatchExercise
  | Stage2FillPrecisionExercise
  | Stage2LaymanToProExercise;

export interface Stage2Data {
  registerPrimer: {
    intro: string;
    keyUpgrades: Array<{
      layman: string;
      pro: string;
      why: string;
    }>;
  };
  exercises: Stage2Exercise[];
}

export interface Stage3Scenario {
  title: string;
  setting: string;
  yourRole: string;
  aiPartnerRole: string;
  objective: string;
  targetTerms: string[];
  openingLine: string;
  followUpTopics: string[];
  proModelResponse: string;
}

export interface Stage3Data {
  scenario: Stage3Scenario;
}

export interface PimsleurDrill {
  id: string;
  order: number;
  conceptTag: string;
  narratorPrompt: string;
  laymanCue: string;
  pauseSeconds: number;
  modelProResponse: string;
  breakdownNote: string;
  targetTerms: string[];
}

export interface PimsleurData {
  intro: string;
  drills: PimsleurDrill[];
}

export interface CoachingEvaluation {
  scores: {
    technicalAccuracy: number;
    terminologyPrecision: number;
    executiveFluency: number;
    overall: number;
  };
  passed: boolean;
  summaryFeedback: string;
  phraseUpgrades: Array<{
    userPhrase: string;
    proReplacement: string;
    reason: string;
  }>;
  upgradedProVersion: string;
  usedTargetTerms: string[];
  missingTargetTerms: string[];
}

export interface RoleplayTurn {
  role: "partner" | "user";
  content: string;
  coaching?: CoachingEvaluation;
  timestamp: string;
}

export interface PersonaPreset {
  id: string;
  label: string;
  role: string;
  audience: string;
  description: string;
}

export const PERSONA_PRESETS: PersonaPreset[] = [
  {
    id: "staff-architect",
    label: "Staff Systems Architect",
    role: "Staff Software / Systems Architect",
    audience: "Principal Engineers & Architecture Review Board",
    description: "Crisp architectural trade-offs, failure modes, and exact systems terminology.",
  },
  {
    id: "solutions-engineer",
    label: "Solutions Engineer",
    role: "Senior Solutions Architect",
    audience: "Enterprise Technical Buyers & CTOs",
    description: "Clear technical credibility bridged smoothly to business reliability and ROI.",
  },
  {
    id: "exec-briefing",
    label: "Executive Briefing",
    role: "Engineering / Technical Leader",
    audience: "VP / C-Suite Stakeholders",
    description: "High-signal, jargon-precise strategic communication focused on risk and impact.",
  },
  {
    id: "senior-ic",
    label: "Senior IC / Tech Lead",
    role: "Senior Engineer leading a project",
    audience: "Cross-functional Product & Engineering Peers",
    description: "Confident standup updates, RFC defenses, and unambiguous implementation specs.",
  },
  {
    id: "fde",
    label: "Forward Deployed Engineer",
    role: "Forward Deployed Software Engineer (FDE)",
    audience: "Enterprise Operators, Data Engineers & Customer Executives",
    description: "Bridge operational workflows to data pipelines, ontologies, and live software architecture.",
  },
  {
    id: "interview-defense",
    label: "Technical Interview / Panel",
    role: "Candidate demonstrating domain mastery",
    audience: "Hiring Bar Raisers & Domain Experts",
    description: "Structured, deeply accurate verbal explanations under probing follow-up questions.",
  },
];
