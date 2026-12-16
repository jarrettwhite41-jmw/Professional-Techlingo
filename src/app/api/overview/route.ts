import { NextResponse } from "next/server";
import { desc, lte } from "drizzle-orm";
import { getDb, isUsingRemotePostgres } from "@/db";
import {
  courses,
  courseSources,
  units,
  lexiconTerms,
  practiceSessions,
} from "@/db/schema";
import { getOrCreateProfile } from "@/lib/srs";
import { extractAiKeyOverrides, getAiStatus } from "@/lib/ai";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const allCourses = await db
      .select()
      .from(courses)
      .orderBy(desc(courses.createdAt));
    const allUnits = await db.select().from(units);
    const allSources = await db.select().from(courseSources);
    const allTerms = await db.select().from(lexiconTerms);
    const dueTerms = await db
      .select()
      .from(lexiconTerms)
      .where(lte(lexiconTerms.nextReviewAt, new Date()));
    const recentSessions = await db
      .select()
      .from(practiceSessions)
      .orderBy(desc(practiceSessions.createdAt))
      .limit(8);

    const enrichedCourses = allCourses.map((course) => {
      const cUnits = allUnits
        .filter((u) => u.courseId === course.id)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const cSources = allSources.filter((s) => s.courseId === course.id);
      const cTerms = allTerms.filter((t) => t.courseId === course.id);
      const completedUnits = cUnits.filter((u) => u.checkpointPassed).length;
      const avgMastery =
        cUnits.length > 0
          ? Math.round(
              cUnits.reduce((acc, u) => acc + u.masteryScore, 0) / cUnits.length
            )
          : 0;

      return {
        ...course,
        unitCount: cUnits.length,
        completedUnits,
        sourceCount: cSources.length,
        termCount: cTerms.length,
        avgMastery,
        units: cUnits.map((u) => ({
          id: u.id,
          orderIndex: u.orderIndex,
          title: u.title,
          summary: u.summary,
          laymanHook: u.laymanHook,
          technicalGoal: u.technicalGoal,
          isUnlocked: u.isUnlocked,
          stage1Completed: u.stage1Completed,
          stage2Completed: u.stage2Completed,
          stage3Completed: u.stage3Completed,
          checkpointPassed: u.checkpointPassed,
          masteryScore: u.masteryScore,
          buildingTerms: cTerms
            .filter((t) => t.unitId === u.id)
            .map((t) => t.term)
            .slice(0, 4),
        })),
      };
    });

    const aiStatus = getAiStatus(extractAiKeyOverrides(request));

    return NextResponse.json({
      profile,
      courses: enrichedCourses,
      stats: {
        totalCourses: allCourses.length,
        totalTerms: allTerms.length,
        dueReviews: dueTerms.length,
        masteredTerms: allTerms.filter((t) => t.masteryLevel >= 80).length,
      },
      recentSessions,
      environment: {
        activeProvider: aiStatus.activeProvider,
        hasAiKey: aiStatus.hasAiKey,
        hasOpenAiKey: aiStatus.hasAiKey,
        hasServerGeminiKey: aiStatus.hasServerGeminiKey,
        hasServerOpenAiKey: aiStatus.hasServerOpenAiKey,
        isRemotePostgres: isUsingRemotePostgres(),
        passcodeEnabled: Boolean(process.env.APP_PASSWORD?.trim()),
      },
    });
  } catch (error) {
    console.error("GET /api/overview error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
