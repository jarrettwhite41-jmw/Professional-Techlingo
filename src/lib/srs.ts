import { eq } from "drizzle-orm";
import type { AppDb } from "@/db";
import { userProfile, practiceSessions } from "@/db/schema";

export interface SrsState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  masteryLevel: number;
}

export interface SrsUpdateResult extends SrsState {
  nextReviewAt: Date;
}

/**
 * SM-2 Spaced Repetition calculation.
 * quality: 1 (Again), 3 (Hard), 4 (Good), 5 (Easy / Fluent)
 */
export function calculateNextSrs(
  quality: number,
  current: SrsState
): SrsUpdateResult {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let { easeFactor, intervalDays, repetitions, masteryLevel } = current;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    masteryLevel = Math.max(0, masteryLevel - 15);
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.round(intervalDays * easeFactor);
    }
    repetitions += 1;
    const gain = q === 5 ? 25 : q === 4 ? 18 : 10;
    masteryLevel = Math.min(100, masteryLevel + gain);
  }

  easeFactor = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2))
  );

  const nextReviewAt = new Date();
  if (q < 3) {
    // Re-queue soon (in 10 minutes) for immediate reinforcement
    nextReviewAt.setMinutes(nextReviewAt.getMinutes() + 10);
  } else {
    nextReviewAt.setDate(nextReviewAt.getDate() + intervalDays);
  }

  return {
    easeFactor,
    intervalDays,
    repetitions,
    masteryLevel,
    nextReviewAt,
  };
}

export interface MemoryStrength {
  recallPct: number;
  halfLifeDays: number;
  status: "new" | "overdue" | "fading" | "strong";
  label: string;
}

/**
 * Half-Life Regression–inspired memory decay estimator (Duolingo HLR).
 * Estimates current recall probability p = 2^(-delta / h) from SM-2 state
 * without requiring extra schema columns.
 */
export function estimateMemoryStrength(
  term: {
    masteryLevel: number;
    intervalDays: number;
    easeFactor: number;
    repetitions: number;
    nextReviewAt: Date | string | null;
  },
  now: Date = new Date()
): MemoryStrength {
  const interval = Math.max(1, term.intervalDays || 1);
  const ease = Math.max(1.3, term.easeFactor || 2.5);
  const mastery = Math.max(0, Math.min(100, term.masteryLevel || 0));
  const reps = Math.max(0, term.repetitions || 0);

  const halfLifeDays = Number(
    Math.max(0.5, interval * (ease / 2.2) * (0.55 + mastery / 120)).toFixed(1)
  );

  if (reps === 0 && mastery < 20) {
    return {
      recallPct: Math.max(20, mastery),
      halfLifeDays,
      status: "new",
      label: "New · Ready for 1st Recall",
    };
  }

  const dueDate = term.nextReviewAt ? new Date(term.nextReviewAt) : now;
  const daysUntilDue =
    (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  const elapsedDays = Math.max(0, interval - daysUntilDue);

  const decayRecall = 100 * Math.pow(2, -elapsedDays / Math.max(0.5, halfLifeDays));
  const recallPct = Math.max(
    8,
    Math.min(100, Math.round(decayRecall * 0.78 + mastery * 0.22))
  );

  if (daysUntilDue <= 0) {
    return {
      recallPct: Math.min(recallPct, 58),
      halfLifeDays,
      status: "overdue",
      label: "Due Now · Fading",
    };
  }

  if (recallPct < 72) {
    return {
      recallPct,
      halfLifeDays,
      status: "fading",
      label: "Fading Soon",
    };
  }

  return {
    recallPct,
    halfLifeDays,
    status: "strong",
    label: "Memory Strong",
  };
}

export async function getOrCreateProfile(db: AppDb) {
  const rows = await db.select().from(userProfile).limit(1);
  if (rows.length > 0) return rows[0];
  const today = new Date().toISOString().slice(0, 10);
  const [created] = await db
    .insert(userProfile)
    .values({
      displayName: "Learner",
      lastActiveDate: today,
    })
    .returning();
  return created;
}

export async function recordPracticeAndAwardXp(
  db: AppDb,
  params: {
    courseId?: number | null;
    unitId?: number | null;
    mode: string;
    xpEarned: number;
    accuracyScore: number;
    terminologyScore: number;
    fluencyScore: number;
    passed: boolean;
    heartsDelta?: number;
  }
) {
  const profile = await getOrCreateProfile(db);
  const today = new Date().toISOString().slice(0, 10);
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);

  let nextDailyXp = profile.dailyXp;
  let nextStreak = profile.streakDays;

  if (profile.lastActiveDate !== today) {
    nextDailyXp = 0;
    if (profile.lastActiveDate === yesterday) {
      nextStreak = profile.streakDays + 1;
    } else if (!profile.lastActiveDate) {
      nextStreak = 1;
    } else {
      nextStreak = 1;
    }
  }

  nextDailyXp += Math.max(0, params.xpEarned);
  const nextHearts = Math.max(
    0,
    Math.min(profile.maxHearts, profile.hearts + (params.heartsDelta ?? 0))
  );

  await db.insert(practiceSessions).values({
    courseId: params.courseId ?? null,
    unitId: params.unitId ?? null,
    mode: params.mode,
    xpEarned: params.xpEarned,
    accuracyScore: params.accuracyScore,
    terminologyScore: params.terminologyScore,
    fluencyScore: params.fluencyScore,
    passed: params.passed,
  });

  const [updated] = await db
    .update(userProfile)
    .set({
      xp: profile.xp + Math.max(0, params.xpEarned),
      dailyXp: nextDailyXp,
      streakDays: nextStreak,
      lastActiveDate: today,
      hearts: nextHearts,
      updatedAt: new Date(),
    })
    .where(eq(userProfile.id, profile.id))
    .returning();

  return updated;
}
