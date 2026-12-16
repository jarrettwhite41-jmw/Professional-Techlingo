import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, courseSources } from "@/db/schema";
import {
  crawlDocsSection,
  extractFromRawText,
  extractFromUploadedFile,
  extractFromUrl,
  extractFromYouTube,
  type ExtractedSource,
} from "@/lib/ingestion";

export const maxDuration = 60;

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "").toLowerCase();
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

    // Track already-ingested origins so repeated URLs or overlapping crawls deduplicate cleanly
    const existingRows = await db
      .select({ id: courseSources.id, origin: courseSources.origin })
      .from(courseSources)
      .where(eq(courseSources.courseId, id));

    const seenOrigins = new Set(
      existingRows
        .map((r) => normalizeOrigin(r.origin || ""))
        .filter((o) => o.startsWith("http"))
    );

    const contentType = request.headers.get("content-type") || "";
    let urls: string[] = [];
    let youtubeUrls: string[] = [];
    let crawlSection = false;
    let maxCrawlPages = 4;
    let rawText = "";
    let rawTextTitle = "";
    let files: File[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const urlsRaw = String(formData.get("urls") || "").trim();
      const ytRaw = String(formData.get("youtubeUrls") || "").trim();
      urls = urlsRaw
        .split(/\n+/)
        .map((u) => u.trim())
        .filter(Boolean);
      youtubeUrls = ytRaw
        .split(/\n+/)
        .map((u) => u.trim())
        .filter(Boolean);
      crawlSection = String(formData.get("crawlSection") || "") === "true";
      maxCrawlPages = Math.max(
        2,
        Math.min(10, Number(formData.get("maxCrawlPages") || 4) || 4)
      );
      rawText = String(formData.get("rawText") || "").trim();
      rawTextTitle = String(formData.get("rawTextTitle") || "").trim();
      files = formData
        .getAll("files")
        .filter((item): item is File => item instanceof File && item.size > 0);
    } else {
      const body = (await request.json()) as {
        urls?: string[];
        youtubeUrls?: string[];
        crawlSection?: boolean;
        maxCrawlPages?: number;
        rawText?: string;
        rawTextTitle?: string;
      };
      urls = Array.isArray(body.urls)
        ? body.urls.map((u) => String(u).trim()).filter(Boolean)
        : [];
      youtubeUrls = Array.isArray(body.youtubeUrls)
        ? body.youtubeUrls.map((u) => String(u).trim()).filter(Boolean)
        : [];
      crawlSection = Boolean(body.crawlSection);
      maxCrawlPages = Math.max(2, Math.min(10, Number(body.maxCrawlPages) || 4));
      rawText = String(body.rawText || "").trim();
      rawTextTitle = String(body.rawTextTitle || "").trim();
    }

    const extractedSources: ExtractedSource[] = [];
    const warnings: string[] = [];
    let skippedDuplicates = 0;

    // 1. Uploaded files
    for (const file of files) {
      try {
        extractedSources.push(await extractFromUploadedFile(file));
      } catch (err) {
        warnings.push(
          err instanceof Error ? err.message : `Failed to parse ${file.name}`
        );
      }
    }

    // 2. Web / Documentation URLs (fetched concurrently in this batch for speed!)
    const freshUrls: string[] = [];
    for (const url of urls) {
      const norm = normalizeOrigin(url);
      if (seenOrigins.has(norm)) {
        skippedDuplicates += 1;
        continue;
      }
      freshUrls.push(url);
    }

    const urlSettled = await Promise.allSettled(
      freshUrls.map((url) =>
        crawlSection ? crawlDocsSection(url, maxCrawlPages) : extractFromUrl(url).then((s) => [s])
      )
    );

    urlSettled.forEach((outcome, idx) => {
      if (outcome.status === "fulfilled") {
        for (const page of outcome.value) {
          const norm = normalizeOrigin(page.origin);
          if (seenOrigins.has(norm)) {
            skippedDuplicates += 1;
            continue;
          }
          seenOrigins.add(norm);
          extractedSources.push(page);
        }
      } else {
        const msg =
          outcome.reason instanceof Error
            ? outcome.reason.message
            : `Failed to fetch ${freshUrls[idx]}`;
        warnings.push(msg);
      }
    });

    // 3. YouTube transcripts
    const ytSettled = await Promise.allSettled(
      youtubeUrls.map((yt) => extractFromYouTube(yt))
    );
    ytSettled.forEach((outcome, idx) => {
      if (outcome.status === "fulfilled") {
        const norm = normalizeOrigin(outcome.value.origin);
        if (!seenOrigins.has(norm)) {
          seenOrigins.add(norm);
          extractedSources.push(outcome.value);
        } else {
          skippedDuplicates += 1;
        }
      } else {
        warnings.push(
          outcome.reason instanceof Error
            ? outcome.reason.message
            : `Failed to fetch YouTube transcript for ${youtubeUrls[idx]}`
        );
      }
    });

    // 4. Raw text notes
    if (rawText.length > 0) {
      try {
        extractedSources.push(
          extractFromRawText(rawText, rawTextTitle || "Pasted Technical Notes")
        );
      } catch (err) {
        warnings.push(
          err instanceof Error ? err.message : "Failed to parse pasted text"
        );
      }
    }

    const added: Array<{
      id: number;
      title: string;
      origin: string;
      sourceType: string;
      wordCount: number;
    }> = [];

    for (const src of extractedSources) {
      const [inserted] = await db
        .insert(courseSources)
        .values({
          courseId: id,
          sourceType: src.sourceType,
          title: src.title,
          origin: src.origin,
          rawText: src.rawText,
          chunks: src.chunks,
          wordCount: src.wordCount,
        })
        .returning();
      if (inserted) {
        added.push({
          id: inserted.id,
          title: inserted.title,
          origin: inserted.origin,
          sourceType: inserted.sourceType,
          wordCount: inserted.wordCount,
        });
      }
    }

    return NextResponse.json(
      {
        added,
        skippedDuplicates,
        warnings,
        totalCourseSources: existingRows.length + added.length,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/courses/[courseId]/sources error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to ingest sources batch",
      },
      { status: 500 }
    );
  }
}
