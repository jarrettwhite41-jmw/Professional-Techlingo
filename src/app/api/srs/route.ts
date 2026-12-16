import { NextResponse } from "next/server";
import { asc, eq, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms } from "@/db/schema";
import { calculateNextSrs, recordPracticeAndAwardXp } from "@/lib/srs";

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
      .limit(15);

    const isAllCaughtUp = due.length === 0;
    if (isAllCaughtUp) {
      // Offer lowest-mastery practice cards even when queue is caught up
      due = await db
        .select()
        .from(lexiconTerms)
        .orderBy(asc(lexiconTerms.masteryLevel))
        .limit(8);
    }

    return NextResponse.json({
      isAllCaughtUp,
      queue: due.map((t) => ({
        ...t,
        courseTitle: courseMap.get(t.courseId)?.title || "Course",
      })),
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
