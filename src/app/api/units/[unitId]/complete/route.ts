import { NextResponse } from "next/server";
import { and, eq, gt, asc } from "drizzle-orm";
import { getDb } from "@/db";
import { units, lexiconTerms } from "@/db/schema";
import { calculateNextSrs, recordPracticeAndAwardXp } from "@/lib/srs";

export async function POST(
  request: Request,
  context: { params: Promise<{ unitId: string }> }
) {
  try {
    const { unitId } = await context.params;
    const id = Number(unitId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "Invalid unit ID" }, { status: 400 });
    }

    const body = (await request.json()) as {
      mode: "stage1" | "stage2" | "stage3" | "pimsleur" | "checkpoint";
      accuracyScore?: number;
      terminologyScore?: number;
      fluencyScore?: number;
      passed?: boolean;
      heartsLost?: number;
    };

    const db = await getDb();
    const [unit] = await db.select().from(units).where(eq(units.id, id));
    if (!unit) {
      return NextResponse.json({ error: "Unit not found" }, { status: 404 });
    }

    const passed = body.passed ?? true;
    const accuracyScore = Math.round(body.accuracyScore ?? 85);
    const terminologyScore = Math.round(body.terminologyScore ?? 85);
    const fluencyScore = Math.round(body.fluencyScore ?? 85);

    const xpMap: Record<string, number> = {
      stage1: 20,
      stage2: 30,
      stage3: 40,
      pimsleur: 25,
      checkpoint: 50,
    };
    const xpEarned = passed ? xpMap[body.mode] ?? 20 : 5;

    const updates: Partial<typeof units.$inferInsert> = {};
    if (passed) {
      if (body.mode === "stage1") updates.stage1Completed = true;
      if (body.mode === "stage2") updates.stage2Completed = true;
      if (body.mode === "stage3") updates.stage3Completed = true;
      if (body.mode === "checkpoint") updates.checkpointPassed = true;
    }

    const s1 = updates.stage1Completed ?? unit.stage1Completed;
    const s2 = updates.stage2Completed ?? unit.stage2Completed;
    const s3 = updates.stage3Completed ?? unit.stage3Completed;
    const cp = updates.checkpointPassed ?? unit.checkpointPassed;

    const completedCount = [s1, s2, s3, cp].filter(Boolean).length;
    const computedMastery = Math.min(
      100,
      Math.max(unit.masteryScore, Math.round((completedCount / 4) * 100))
    );
    updates.masteryScore = computedMastery;

    const [updatedUnit] = await db
      .update(units)
      .set(updates)
      .where(eq(units.id, id))
      .returning();

    let unlockedNextUnitId: number | null = null;
    if (passed && (body.mode === "checkpoint" || body.mode === "stage3")) {
      const nextUnits = await db
        .select()
        .from(units)
        .where(
          and(
            eq(units.courseId, unit.courseId),
            gt(units.orderIndex, unit.orderIndex)
          )
        )
        .orderBy(asc(units.orderIndex))
        .limit(1);

      if (nextUnits[0] && !nextUnits[0].isUnlocked) {
        await db
          .update(units)
          .set({ isUnlocked: true })
          .where(eq(units.id, nextUnits[0].id));
        unlockedNextUnitId = nextUnits[0].id;
      }
    }

    // Reinforce this unit's lexicon terms via SM-2 when completing stage2/3/pimsleur/checkpoint
    if (passed && body.mode !== "stage1") {
      const unitTerms = await db
        .select()
        .from(lexiconTerms)
        .where(eq(lexiconTerms.unitId, unit.id));

      const quality =
        terminologyScore >= 85 ? 5 : terminologyScore >= 70 ? 4 : 3;

      for (const term of unitTerms) {
        const nextSrs = calculateNextSrs(quality, {
          easeFactor: term.easeFactor,
          intervalDays: term.intervalDays,
          repetitions: term.repetitions,
          masteryLevel: term.masteryLevel,
        });
        await db
          .update(lexiconTerms)
          .set(nextSrs)
          .where(eq(lexiconTerms.id, term.id));
      }
    }

    const profile = await recordPracticeAndAwardXp(db, {
      courseId: unit.courseId,
      unitId: unit.id,
      mode: body.mode,
      xpEarned,
      accuracyScore,
      terminologyScore,
      fluencyScore,
      passed,
      heartsDelta: body.heartsLost ? -Math.abs(body.heartsLost) : 0,
    });

    return NextResponse.json({
      unit: updatedUnit,
      profile,
      xpEarned,
      unlockedNextUnitId,
    });
  } catch (error) {
    console.error("POST /api/units/[unitId]/complete error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save progress" },
      { status: 500 }
    );
  }
}
