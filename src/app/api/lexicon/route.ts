import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, lexiconTerms } from "@/db/schema";
import { estimateMemoryStrength } from "@/lib/srs";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const { searchParams } = new URL(request.url);
    const courseIdParam = searchParams.get("courseId");
    const sortParam = searchParams.get("sort") || "alpha";
    const q = (searchParams.get("q") || "").trim().toLowerCase();

    const allCourses = await db.select().from(courses);
    const courseMap = new Map(allCourses.map((c) => [c.id, c]));

    const rawTerms = courseIdParam
      ? await db
          .select()
          .from(lexiconTerms)
          .where(eq(lexiconTerms.courseId, Number(courseIdParam)))
          .orderBy(asc(lexiconTerms.term))
      : await db
          .select()
          .from(lexiconTerms)
          .orderBy(asc(lexiconTerms.term));

    const now = new Date();
    let filtered = rawTerms
      .filter((t) => {
        if (!q) return true;
        return (
          t.term.toLowerCase().includes(q) ||
          t.laymanEquivalent.toLowerCase().includes(q) ||
          t.technicalDefinition.toLowerCase().includes(q)
        );
      })
      .map((t) => ({
        ...t,
        courseTitle: courseMap.get(t.courseId)?.title || "Course",
        courseDomain: courseMap.get(t.courseId)?.domain || "General",
        memoryStrength: estimateMemoryStrength(t, now),
      }));

    if (sortParam === "decay") {
      filtered = filtered.sort(
        (a, b) => a.memoryStrength.recallPct - b.memoryStrength.recallPct
      );
    }

    return NextResponse.json({
      terms: filtered,
      courses: allCourses.map((c) => ({ id: c.id, title: c.title, domain: c.domain })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load lexicon" },
      { status: 500 }
    );
  }
}
