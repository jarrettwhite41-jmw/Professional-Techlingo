import { NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, courseSources, lexiconTerms, units } from "@/db/schema";
import { extractAiKeyOverrides, generateSyllabusWave } from "@/lib/ai";
import { getOrCreateProfile } from "@/lib/srs";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const id = Number(courseId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "Invalid course ID" }, { status: 400 });
    }

    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const [course] = await db.select().from(courses).where(eq(courses.id, id));
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const body = (await request.json()) as {
      sourceIds?: number[];
      targetUnitsCount?: number;
      requestedTitle?: string;
      isFirstWave?: boolean;
      waveNumber?: number;
      totalWaves?: number;
    };

    const waveSources =
      Array.isArray(body.sourceIds) && body.sourceIds.length > 0
        ? await db
            .select()
            .from(courseSources)
            .where(inArray(courseSources.id, body.sourceIds))
        : await db
            .select()
            .from(courseSources)
            .where(eq(courseSources.courseId, id));

    const scopedSources = waveSources.filter((s) => s.courseId === id);
    if (scopedSources.length === 0) {
      return NextResponse.json(
        { error: "No ingested sources found for this syllabus wave." },
        { status: 400 }
      );
    }

    const existingUnits = await db
      .select()
      .from(units)
      .where(eq(units.courseId, id))
      .orderBy(asc(units.orderIndex));

    const existingTermsRows = await db
      .select()
      .from(lexiconTerms)
      .where(eq(lexiconTerms.courseId, id));

    const startDayNumber = existingUnits.length + 1;
    const targetUnitsCount = Math.max(
      1,
      Math.min(6, Number(body.targetUnitsCount) || 4)
    );
    const isFirstWave =
      body.isFirstWave ?? existingUnits.length === 0;

    const { syllabus, usedAi, modelUsed } = await generateSyllabusWave({
      sources: scopedSources.map((s) => ({
        title: s.title,
        sourceType: s.sourceType,
        rawText: s.rawText,
      })),
      requestedTitle:
        (body.requestedTitle || "").trim() ||
        (course.title !== "Building Curriculum..." ? course.title : undefined),
      targetPersona: course.targetPersona,
      targetAudience: course.targetAudience,
      startDayNumber,
      targetUnitsCount,
      existingUnitTitles: existingUnits.map((u) => u.title),
      existingTerms: existingTermsRows.map((t) => t.term),
      isFirstWave,
      waveNumber: Math.max(1, Number(body.waveNumber) || 1),
      totalWaves: Math.max(1, Number(body.totalWaves) || 1),
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    let updatedCourse = course;
    if (isFirstWave || course.title === "Building Curriculum...") {
      const nextTitle =
        (body.requestedTitle || "").trim() ||
        syllabus.title ||
        scopedSources[0]?.title ||
        course.title;
      const [savedCourse] = await db
        .update(courses)
        .set({
          title: nextTitle,
          description: syllabus.description || course.description,
          domain: syllabus.domain || course.domain,
          accentToken: syllabus.accentToken || course.accentToken || "emerald",
          updatedAt: new Date(),
        })
        .where(eq(courses.id, id))
        .returning();
      if (savedCourse) updatedCourse = savedCourse;
    } else {
      await db
        .update(courses)
        .set({ updatedAt: new Date() })
        .where(eq(courses.id, id));
    }

    // Unlock the first new unit if this is Day 1 OR if the user already completed the prior last Day
    const lastExisting = existingUnits[existingUnits.length - 1];
    const shouldUnlockFirstNew =
      existingUnits.length === 0 ||
      Boolean(lastExisting?.checkpointPassed || lastExisting?.stage3Completed);

    const unitIdByOrder = new Map<number, number>();
    const newUnits = [];

    for (let i = 0; i < syllabus.units.length; i++) {
      const u = syllabus.units[i];
      const orderIndex = startDayNumber + i;
      const [inserted] = await db
        .insert(units)
        .values({
          courseId: id,
          orderIndex,
          title: u.title,
          summary: u.summary,
          laymanHook: u.laymanHook,
          technicalGoal: u.technicalGoal,
          sourceExcerpt: u.sourceExcerpt || "",
          isUnlocked: i === 0 && shouldUnlockFirstNew,
          masteryScore: 0,
        })
        .returning();
      unitIdByOrder.set(orderIndex, inserted.id);
      newUnits.push(inserted);
    }

    // Insert new lexicon terms, skipping case-insensitive duplicates against earlier waves
    const seenTermNames = new Set(
      existingTermsRows.map((t) => t.term.trim().toLowerCase())
    );
    const now = new Date();
    let newLexiconCount = 0;

    for (const item of syllabus.lexicon) {
      const cleanTerm = item.term?.trim();
      if (!cleanTerm) continue;
      const key = cleanTerm.toLowerCase();
      if (seenTermNames.has(key)) continue;
      seenTermNames.add(key);

      const linkedUnitId =
        unitIdByOrder.get(item.unitOrderIndex) ?? newUnits[0]?.id ?? null;

      await db.insert(lexiconTerms).values({
        courseId: id,
        unitId: linkedUnitId,
        term: cleanTerm,
        phoneticHint: item.phoneticHint || "",
        laymanEquivalent: item.laymanEquivalent,
        technicalDefinition: item.technicalDefinition,
        proUsageExample: item.proUsageExample,
        nextReviewAt: now,
      });
      newLexiconCount += 1;
    }

    return NextResponse.json(
      {
        course: updatedCourse,
        newUnits,
        newLexiconCount,
        totalUnits: existingUnits.length + newUnits.length,
        usedAi,
        modelUsed,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/courses/[courseId]/synthesize error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to synthesize syllabus wave",
      },
      { status: 500 }
    );
  }
}
