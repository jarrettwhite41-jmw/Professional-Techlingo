import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms, units } from "@/db/schema";
import { extractAiKeyOverrides } from "@/lib/ai";
import { generatePimsleurChapter } from "@/lib/pimsleur-session";
import { estimateMemoryStrength, getOrCreateProfile } from "@/lib/srs";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      courseId?: number | null;
      dayNumber?: number;
      chapterNumber: number;
      totalChapters: number;
      previouslyCoveredTerms?: string[];
    };

    const totalChapters = Math.max(1, Math.min(6, Number(body.totalChapters) || 2));
    const chapterNumber = Math.max(
      1,
      Math.min(totalChapters, Number(body.chapterNumber) || 1)
    );
    const dayNumber = Math.max(1, Number(body.dayNumber) || 1);

    const allCourses = await db.select().from(courses);
    const selectedCourse =
      (body.courseId
        ? allCourses.find((c) => c.id === Number(body.courseId))
        : null) ?? allCourses[0];

    if (!selectedCourse) {
      return NextResponse.json(
        { error: "No course found to generate audio session from." },
        { status: 404 }
      );
    }

    const courseUnits = await db
      .select()
      .from(units)
      .where(eq(units.courseId, selectedCourse.id))
      .orderBy(asc(units.orderIndex));

    const courseTerms = await db
      .select()
      .from(lexiconTerms)
      .where(eq(lexiconTerms.courseId, selectedCourse.id));

    // Map Day 1 -> Unit 1, Day 2 -> Unit 2 (carrying over Day 1's words!), etc.
    const baseUnitIdx =
      courseUnits.length > 0 ? (dayNumber - 1) % courseUnits.length : 0;
    const chapterUnitIdx =
      courseUnits.length > 0
        ? (baseUnitIdx + Math.floor((chapterNumber - 1) / 2)) % courseUnits.length
        : 0;
    const focusUnit = courseUnits[chapterUnitIdx];

    // Prefer terms linked to this Day's unit, with clean rotation across chapters
    const unitLinkedTerms = focusUnit
      ? courseTerms.filter((t) => t.unitId === focusUnit.id)
      : [];
    const poolTerms = unitLinkedTerms.length >= 2 ? unitLinkedTerms : courseTerms;

    const termsPerChapter = 3;
    const startTermIdx =
      poolTerms.length > 0
        ? ((chapterNumber - 1) * 2) % poolTerms.length
        : 0;
    const focusTermsSlice = [];
    for (let i = 0; i < Math.min(termsPerChapter, poolTerms.length); i++) {
      focusTermsSlice.push(poolTerms[(startTermIdx + i) % poolTerms.length]);
    }

    // Cumulative spiral recall: gather terms from earlier Days (Units < focusUnit) PLUS earlier chapters in this session!
    const earlierUnitIds = new Set(
      courseUnits
        .filter((u) => focusUnit && u.orderIndex < focusUnit.orderIndex)
        .map((u) => u.id)
    );
    const prevSet = new Set(
      (body.previouslyCoveredTerms || []).map((t) => t.toLowerCase())
    );
    const focusTermNames = new Set(
      focusTermsSlice.map((t) => t.term.toLowerCase())
    );

    const now = new Date();
    const spiralTerms = courseTerms
      .filter(
        (t) =>
          !focusTermNames.has(t.term.toLowerCase()) &&
          (prevSet.has(t.term.toLowerCase()) ||
            (t.unitId !== null && earlierUnitIds.has(t.unitId)))
      )
      .sort(
        (a, b) =>
          estimateMemoryStrength(a, now).recallPct -
          estimateMemoryStrength(b, now).recallPct
      )
      .slice(0, 4);

    const chapter = await generatePimsleurChapter({
      courseTitle: selectedCourse.title,
      courseDomain: selectedCourse.domain,
      targetPersona: selectedCourse.targetPersona,
      targetAudience: selectedCourse.targetAudience,
      dayNumber,
      chapterNumber,
      totalChapters,
      focusUnits: focusUnit
        ? [
            {
              title: focusUnit.title,
              summary: focusUnit.summary,
              sourceExcerpt: focusUnit.sourceExcerpt,
            },
          ]
        : [],
      focusTerms: focusTermsSlice.map((t) => ({
        term: t.term,
        laymanEquivalent: t.laymanEquivalent,
        technicalDefinition: t.technicalDefinition,
        proUsageExample: t.proUsageExample,
      })),
      spiralReviewTerms: spiralTerms.map((t) => ({
        term: t.term,
        laymanEquivalent: t.laymanEquivalent,
        proUsageExample: t.proUsageExample,
      })),
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    return NextResponse.json({
      chapter,
      courseId: selectedCourse.id,
      courseTitle: selectedCourse.title,
    });
  } catch (error) {
    console.error("POST /api/pimsleur/chapter error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate Pimsleur audio chapter",
      },
      { status: 500 }
    );
  }
}
