import { NextResponse } from "next/server";
import { asc, eq, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms } from "@/db/schema";
import {
  calculateNextSrs,
  estimateMemoryStrength,
  recordPracticeAndAwardXp,
} from "@/lib/srs";

export async function GET() {
  try {
    const db = await getDb();
    const now = new Date();
    const allCourses = await db.select().from(courses);
    const courseMap = new Map(allCourses.map((c) => [c.id, c]));

    let due = await db
      .select()
      .from(lexiconTerms)
      .where(lte(lexiconTerms.nextReviewAt, now))
      .orderBy(asc(lexiconTerms.nextReviewAt))
      .limit(25);

    const isAllCaughtUp = due.length === 0;
    if (isAllCaughtUp) {
      // Offer lowest-recall / lowest-mastery practice cards even when queue is caught up
      due = await db
        .select()
        .from(lexiconTerms)
        .orderBy(asc(lexiconTerms.masteryLevel))
        .limit(15);
    }

    // Half-Life Regression & Birdbrain priority: surface terms with lowest predicted recall first
    const enriched = due
      .map((t) => {
        const course = courseMap.get(t.courseId);
        return {
          ...t,
          courseTitle: course?.title || "Course",
          targetPersona: course?.targetPersona || "Senior Domain Practitioner",
          targetAudience: course?.targetAudience || "Cross-Functional Stakeholders",
          memoryStrength: estimateMemoryStrength(t, now),
        };
      })
      .sort((a, b) => a.memoryStrength.recallPct - b.memoryStrength.recallPct)
      .slice(0, isAllCaughtUp ? 8 : 15);

    return NextResponse.json({
      isAllCaughtUp,
      queue: enriched,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load SRS queue" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const body = (await request.json()) as {
      termId: number;
      quality: number; // 1 (Again), 3 (Hard), 4 (Good), 5 (Fluent)
    };

    const [term] = await db
      .select()
      .from(lexiconTerms)
      .where(eq(lexiconTerms.id, body.termId));
    if (!term) {
      return NextResponse.json({ error: "Term not found" }, { status: 404 });
    }

    const next = calculateNextSrs(body.quality, {
      easeFactor: term.easeFactor,
      intervalDays: term.intervalDays,
      repetitions: term.repetitions,
      masteryLevel: term.masteryLevel,
    });

    const [updatedTerm] = await db
      .update(lexiconTerms)
      .set(next)
      .where(eq(lexiconTerms.id, term.id))
      .returning();

    const xpEarned = body.quality >= 4 ? 10 : body.quality === 3 ? 6 : 2;
    const profile = await recordPracticeAndAwardXp(db, {
      courseId: term.courseId,
      unitId: term.unitId,
      mode: "srs",
      xpEarned,
      accuracyScore: body.quality * 20,
      terminologyScore: body.quality * 20,
      fluencyScore: body.quality * 20,
      passed: body.quality >= 3,
    });

    return NextResponse.json({
      term: updatedTerm,
      profile,
      xpEarned,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update SRS card" },
      { status: 500 }
    );
  }
}
