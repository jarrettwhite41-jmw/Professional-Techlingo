import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, units, lexiconTerms } from "@/db/schema";
import {
  extractAiKeyOverrides,
  generatePimsleurData,
  generateStage1Data,
  generateStage2Data,
  generateStage3Data,
} from "@/lib/ai";
import { getOrCreateProfile } from "@/lib/srs";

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
      stage: "stage1" | "stage2" | "stage3" | "pimsleur";
      forceRegenerate?: boolean;
    };
    const stage = body.stage;

    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const [unit] = await db.select().from(units).where(eq(units.id, id));
    if (!unit) {
      return NextResponse.json({ error: "Unit not found" }, { status: 404 });
    }

    const [course] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, unit.courseId));
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // Return cached Phase 2 lesson immediately unless forceRegenerate
    if (!body.forceRegenerate) {
      if (stage === "stage1" && unit.stage1Data) {
        return NextResponse.json({ data: unit.stage1Data, cached: true });
      }
      if (stage === "stage2" && unit.stage2Data) {
        return NextResponse.json({ data: unit.stage2Data, cached: true });
      }
      if (stage === "stage3" && unit.stage3Data) {
        return NextResponse.json({ data: unit.stage3Data, cached: true });
      }
      if (stage === "pimsleur" && unit.pimsleurData) {
        return NextResponse.json({ data: unit.pimsleurData, cached: true });
      }
    }

    const unitTerms = await db
      .select()
      .from(lexiconTerms)
      .where(eq(lexiconTerms.unitId, unit.id));

    const fallbackCourseTerms =
      unitTerms.length > 0
        ? unitTerms
        : await db
            .select()
            .from(lexiconTerms)
            .where(eq(lexiconTerms.courseId, course.id));

    const apiKeyOverride = extractAiKeyOverrides(request);

    if (stage === "stage1") {
      const data = await generateStage1Data({
        courseTitle: course.title,
        targetPersona: course.targetPersona,
        targetAudience: course.targetAudience,
        unitTitle: unit.title,
        unitSummary: unit.summary,
        laymanHook: unit.laymanHook,
        technicalGoal: unit.technicalGoal,
        sourceExcerpt: unit.sourceExcerpt,
        lexiconTerms: fallbackCourseTerms.map((t) => ({
          term: t.term,
          laymanEquivalent: t.laymanEquivalent,
          technicalDefinition: t.technicalDefinition,
        })),
        apiKeyOverride,
        preferredModel: profile.preferredModel,
      });
      await db.update(units).set({ stage1Data: data }).where(eq(units.id, id));
      return NextResponse.json({ data, cached: false });
    }

    if (stage === "stage2") {
      const data = await generateStage2Data({
        courseTitle: course.title,
        targetPersona: course.targetPersona,
        targetAudience: course.targetAudience,
        unitTitle: unit.title,
        unitSummary: unit.summary,
        technicalGoal: unit.technicalGoal,
        sourceExcerpt: unit.sourceExcerpt,
        lexiconTerms: fallbackCourseTerms.map((t) => ({
          term: t.term,
          laymanEquivalent: t.laymanEquivalent,
          technicalDefinition: t.technicalDefinition,
          proUsageExample: t.proUsageExample,
        })),
        apiKeyOverride,
        preferredModel: profile.preferredModel,
      });
      await db.update(units).set({ stage2Data: data }).where(eq(units.id, id));
      return NextResponse.json({ data, cached: false });
    }

    if (stage === "stage3") {
      const data = await generateStage3Data({
        courseTitle: course.title,
        targetPersona: course.targetPersona,
        targetAudience: course.targetAudience,
        unitTitle: unit.title,
        unitSummary: unit.summary,
        technicalGoal: unit.technicalGoal,
        sourceExcerpt: unit.sourceExcerpt,
        lexiconTerms: fallbackCourseTerms.map((t) => ({
          term: t.term,
          technicalDefinition: t.technicalDefinition,
        })),
        apiKeyOverride,
        preferredModel: profile.preferredModel,
      });
      await db.update(units).set({ stage3Data: data }).where(eq(units.id, id));
      return NextResponse.json({ data, cached: false });
    }

    if (stage === "pimsleur") {
      const data = await generatePimsleurData({
        courseTitle: course.title,
        targetPersona: course.targetPersona,
        targetAudience: course.targetAudience,
        unitTitle: unit.title,
        unitSummary: unit.summary,
        sourceExcerpt: unit.sourceExcerpt,
        lexiconTerms: fallbackCourseTerms.map((t) => ({
          term: t.term,
          laymanEquivalent: t.laymanEquivalent,
          proUsageExample: t.proUsageExample,
        })),
        apiKeyOverride,
        preferredModel: profile.preferredModel,
      });
      await db.update(units).set({ pimsleurData: data }).where(eq(units.id, id));
      return NextResponse.json({ data, cached: false });
    }

    return NextResponse.json({ error: "Invalid stage" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/units/[unitId]/stage error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate stage" },
      { status: 500 }
    );
  }
}
