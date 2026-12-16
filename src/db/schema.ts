import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  real,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type {
  SourceChunk,
  Stage1Data,
  Stage2Data,
  Stage3Data,
  PimsleurData,
} from "@/lib/types";

export const userProfile = pgTable("user_profile", {
  id: serial("id").primaryKey(),
  displayName: text("display_name").notNull().default("Learner"),
  xp: integer("xp").notNull().default(0),
  dailyXp: integer("daily_xp").notNull().default(0),
  dailyXpGoal: integer("daily_xp_goal").notNull().default(50),
  streakDays: integer("streak_days").notNull().default(1),
  lastActiveDate: text("last_active_date").notNull().default(""),
  hearts: integer("hearts").notNull().default(5),
  maxHearts: integer("max_hearts").notNull().default(5),
  heartsEnabled: boolean("hearts_enabled").notNull().default(true),
  ttsVoice: text("tts_voice").notNull().default("alloy"),
  preferredModel: text("preferred_model").notNull().default("gpt-4o-mini"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  domain: text("domain").notNull(),
  targetPersona: text("target_persona").notNull(),
  targetAudience: text("target_audience").notNull(),
  accentToken: text("accent_token").notNull().default("emerald"),
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const courseSources = pgTable("course_sources", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  sourceType: text("source_type").notNull(), // "file" | "url" | "text" | "youtube"
  title: text("title").notNull(),
  origin: text("origin").notNull().default(""),
  rawText: text("raw_text").notNull(),
  chunks: jsonb("chunks").$type<SourceChunk[]>().notNull().default([]),
  wordCount: integer("word_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const units = pgTable("units", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  laymanHook: text("layman_hook").notNull(),
  technicalGoal: text("technical_goal").notNull(),
  sourceExcerpt: text("source_excerpt").notNull().default(""),
  isUnlocked: boolean("is_unlocked").notNull().default(false),
  stage1Completed: boolean("stage1_completed").notNull().default(false),
  stage2Completed: boolean("stage2_completed").notNull().default(false),
  stage3Completed: boolean("stage3_completed").notNull().default(false),
  checkpointPassed: boolean("checkpoint_passed").notNull().default(false),
  masteryScore: integer("mastery_score").notNull().default(0),
  stage1Data: jsonb("stage1_data").$type<Stage1Data | null>(),
  stage2Data: jsonb("stage2_data").$type<Stage2Data | null>(),
  stage3Data: jsonb("stage3_data").$type<Stage3Data | null>(),
  pimsleurData: jsonb("pimsleur_data").$type<PimsleurData | null>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const lexiconTerms = pgTable("lexicon_terms", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  unitId: integer("unit_id").references(() => units.id, { onDelete: "set null" }),
  term: text("term").notNull(),
  phoneticHint: text("phonetic_hint").notNull().default(""),
  laymanEquivalent: text("layman_equivalent").notNull(),
  technicalDefinition: text("technical_definition").notNull(),
  proUsageExample: text("pro_usage_example").notNull(),
  // SM-2 Spaced Repetition fields
  easeFactor: real("ease_factor").notNull().default(2.5),
  intervalDays: integer("interval_days").notNull().default(0),
  repetitions: integer("repetitions").notNull().default(0),
  masteryLevel: integer("mastery_level").notNull().default(0), // 0-100
  nextReviewAt: timestamp("next_review_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const practiceSessions = pgTable("practice_sessions", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => courses.id, {
    onDelete: "set null",
  }),
  unitId: integer("unit_id").references(() => units.id, {
    onDelete: "set null",
  }),
  mode: text("mode").notNull(), // "stage1" | "stage2" | "stage3" | "pimsleur" | "checkpoint" | "lightning" | "srs"
  xpEarned: integer("xp_earned").notNull().default(0),
  accuracyScore: integer("accuracy_score").notNull().default(0),
  terminologyScore: integer("terminology_score").notNull().default(0),
  fluencyScore: integer("fluency_score").notNull().default(0),
  passed: boolean("passed").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
