import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms, units } from "@/db/schema";
import { extractAiKeyOverrides } from "@/lib/ai";
import { generatePimsleurChapter } from "@/lib/pimsleur-session";
import { getOrCreateProfile } from "@/lib/srs";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      courseId?: number | null;
      chapterNumber: number;
      totalChapters: number;
      previouslyCoveredTerms?: string[];
    };

    const totalChapters = Math.max(1, Math.min(6, Number(body.totalChapters) || 2));
    const chapterNumber = Math.max(
      1,
      Math.min(totalChapters, Number(body.chapterNumber) || 1)
    );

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

    // Rotate through units & lexicon cleanly across the 2, 4, or 6 chapters
    const unitIndex =
      courseUnits.length > 0 ? (chapterNumber - 1) % courseUnits.length : 0;
    const focusUnit = courseUnits[unitIndex];

    const termsPerChapter = 3;
    const startTermIdx =
      courseTerms.length > 0
        ? ((chapterNumber - 1) * termsPerChapter) % courseTerms.length
        : 0;
    const focusTermsSlice = [];
    for (
      let i = 0;
      i < Math.min(termsPerChapter, courseTerms.length);
      i++
    ) {
      focusTermsSlice.push(
        courseTerms[(startTermIdx + i) % courseTerms.length]
      );
    }

    const prevSet = new Set(
      (body.previouslyCoveredTerms || []).map((t) => t.toLowerCase())
    );
    const spiralTerms = courseTerms
      .filter((t) => prevSet.has(t.term.toLowerCase()))
      .slice(0, 3);

    const chapter = await generatePimsleurChapter({
      courseTitle: selectedCourse.title,
      courseDomain: selectedCourse.domain,
      targetPersona: selectedCourse.targetPersona,
      targetAudience: selectedCourse.targetAudience,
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
