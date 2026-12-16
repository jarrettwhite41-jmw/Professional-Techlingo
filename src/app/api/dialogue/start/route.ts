import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms, units } from "@/db/schema";
import { extractAiKeyOverrides } from "@/lib/ai";
import {
  startDialogueSession,
  type DialogueModeId,
  type DialoguePressure,
} from "@/lib/dialogue";
import { getOrCreateProfile } from "@/lib/srs";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      courseId?: number | null;
      mode: DialogueModeId;
      pressure?: DialoguePressure;
      customContext?: string;
    };

    const allCourses = await db.select().from(courses);
    const selectedCourse =
      (body.courseId
        ? allCourses.find((c) => c.id === Number(body.courseId))
        : null) ?? allCourses[0];

    const courseUnits = selectedCourse
      ? await db
          .select()
          .from(units)
          .where(eq(units.courseId, selectedCourse.id))
          .orderBy(asc(units.orderIndex))
      : [];

    const courseLexicon = selectedCourse
      ? await db
          .select()
          .from(lexiconTerms)
          .where(eq(lexiconTerms.courseId, selectedCourse.id))
      : await db.select().from(lexiconTerms).limit(14);

    const brief = await startDialogueSession({
      mode: body.mode || "tech_interview",
      pressure: body.pressure || "realistic",
      courseTitle: selectedCourse?.title || "Technical Communication",
      courseDomain: selectedCourse?.domain || "Systems & Software",
      targetPersona: selectedCourse?.targetPersona || "Senior Engineer",
      unitSummaries: courseUnits.map(
        (u) => `${u.title}: ${u.technicalGoal}`
      ),
      lexiconTerms: courseLexicon.map((t) => ({
        term: t.term,
        laymanEquivalent: t.laymanEquivalent,
        technicalDefinition: t.technicalDefinition,
      })),
      customContext: body.customContext,
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    return NextResponse.json({
      brief,
      courseId: selectedCourse?.id ?? null,
    });
  } catch (error) {
    console.error("POST /api/dialogue/start error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start dialogue session",
      },
      { status: 500 }
    );
  }
}
