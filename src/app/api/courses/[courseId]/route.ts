import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, courseSources, units, lexiconTerms } from "@/db/schema";
import {
  extractFromRawText,
  extractFromUploadedFile,
  extractFromUrl,
  extractFromYouTube,
  type ExtractedSource,
} from "@/lib/ingestion";

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const id = Number(courseId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "Invalid course ID" }, { status: 400 });
    }

    const db = await getDb();
    const [course] = await db.select().from(courses).where(eq(courses.id, id));
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const courseUnits = await db
      .select()
      .from(units)
      .where(eq(units.courseId, id))
      .orderBy(asc(units.orderIndex));

    const sources = await db
      .select({
        id: courseSources.id,
        courseId: courseSources.courseId,
        sourceType: courseSources.sourceType,
        title: courseSources.title,
        origin: courseSources.origin,
        wordCount: courseSources.wordCount,
        createdAt: courseSources.createdAt,
      })
      .from(courseSources)
      .where(eq(courseSources.courseId, id));

    const terms = await db
      .select()
      .from(lexiconTerms)
      .where(eq(lexiconTerms.courseId, id));

    return NextResponse.json({
      course,
      units: courseUnits,
      sources,
      lexicon: terms,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load course" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const id = Number(courseId);
    if (!Number.isInteger(id)) {
      return NextResponse.json({ error: "Invalid course ID" }, { status: 400 });
    }
    const db = await getDb();
    await db.delete(courses).where(eq(courses.id, id));
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete course" },
      { status: 500 }
    );
  }
}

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
    const [course] = await db.select().from(courses).where(eq(courses.id, id));
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const formData = await request.formData();
    const sourceType = String(formData.get("sourceType") || "text");
    let extracted: ExtractedSource;

    if (sourceType === "file") {
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "No file provided" }, { status: 400 });
      }
      extracted = await extractFromUploadedFile(file);
    } else if (sourceType === "url") {
      extracted = await extractFromUrl(String(formData.get("url") || ""));
    } else if (sourceType === "youtube") {
      extracted = await extractFromYouTube(String(formData.get("url") || ""));
    } else {
      extracted = extractFromRawText(
        String(formData.get("rawText") || ""),
        String(formData.get("title") || "Additional Notes")
      );
    }

    const [created] = await db
      .insert(courseSources)
      .values({
        courseId: id,
        sourceType: extracted.sourceType,
        title: extracted.title,
        origin: extracted.origin,
        rawText: extracted.rawText,
        chunks: extracted.chunks,
        wordCount: extracted.wordCount,
      })
      .returning();

    return NextResponse.json({ source: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to attach source" },
      { status: 500 }
    );
  }
}
