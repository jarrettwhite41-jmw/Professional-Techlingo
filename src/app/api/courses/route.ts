import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { courses, courseSources, units, lexiconTerms } from "@/db/schema";
import {
  crawlDocsSection,
  extractFromRawText,
  extractFromUploadedFile,
  extractFromUrl,
  extractFromYouTube,
  type ExtractedSource,
} from "@/lib/ingestion";
import { extractAiKeyOverrides, generateCourseSyllabus } from "@/lib/ai";
import { getOrCreateProfile } from "@/lib/srs";

export const maxDuration = 60;

export async function GET() {
  try {
    const db = await getDb();
    const list = await db.select().from(courses).orderBy(desc(courses.createdAt));
    return NextResponse.json({ courses: list });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load courses" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const formData = await request.formData();

    const requestedTitle = String(formData.get("title") || "").trim();
    const targetPersona =
      String(formData.get("targetPersona") || "").trim() ||
      "Senior Technical Practitioner";
    const targetAudience =
      String(formData.get("targetAudience") || "").trim() ||
      "Engineering Peers & Leadership";
    const rawText = String(formData.get("rawText") || "").trim();
    const rawTextTitle = String(formData.get("rawTextTitle") || "").trim();

    const urlsRaw = String(formData.get("urls") || "").trim();
    const youtubeRaw = String(formData.get("youtubeUrls") || "").trim();
    const crawlSection = String(formData.get("crawlSection") || "") === "true";
    const maxCrawlPages = Math.max(
      2,
      Math.min(6, Number(formData.get("maxCrawlPages") || 4) || 4)
    );

    const files = formData
      .getAll("files")
      .filter((item): item is File => item instanceof File && item.size > 0);

    const extractedSources: ExtractedSource[] = [];
    const warnings: string[] = [];

    for (const file of files) {
      try {
        extractedSources.push(await extractFromUploadedFile(file));
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : `Failed to parse ${file.name}`);
      }
    }

    const urls = urlsRaw
      .split(/\n+/)
      .map((u) => u.trim())
      .filter(Boolean);
    const seenOrigins = new Set<string>();
    const totalPageBudget = 8;

    for (const url of urls) {
      if (seenOrigins.size >= totalPageBudget) break;
      try {
        if (crawlSection) {
          const perSeedLimit = Math.min(
            maxCrawlPages,
            totalPageBudget - seenOrigins.size
          );
          const crawled = await crawlDocsSection(url, perSeedLimit);
          for (const page of crawled) {
            const norm = page.origin.replace(/\/+$/, "");
            if (!seenOrigins.has(norm)) {
              seenOrigins.add(norm);
              extractedSources.push(page);
            }
          }
        } else {
          const single = await extractFromUrl(url);
          const norm = single.origin.replace(/\/+$/, "");
          if (!seenOrigins.has(norm)) {
            seenOrigins.add(norm);
            extractedSources.push(single);
          }
        }
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : `Failed to fetch ${url}`);
      }
    }

    const ytUrls = youtubeRaw
      .split(/\n+/)
      .map((u) => u.trim())
      .filter(Boolean);
    for (const ytUrl of ytUrls) {
      try {
        extractedSources.push(await extractFromYouTube(ytUrl));
      } catch (err) {
        warnings.push(
          err instanceof Error ? err.message : `Failed to fetch YouTube transcript for ${ytUrl}`
        );
      }
    }

    if (rawText.length > 0) {
      try {
        extractedSources.push(
          extractFromRawText(rawText, rawTextTitle || "Pasted Technical Notes")
        );
      } catch (err) {
        warnings.push(err instanceof Error ? err.message : "Failed to parse pasted text");
      }
    }

    if (extractedSources.length === 0) {
      return NextResponse.json(
        {
          error:
            warnings[0] ||
            "Please add at least one source (file upload, URL, YouTube link, or pasted text).",
          warnings,
        },
        { status: 400 }
      );
    }

    const combinedText = extractedSources
      .map((s) => `=== SOURCE: ${s.title} (${s.sourceType}) ===\n${s.rawText}`)
      .join("\n\n");

    const { syllabus, usedAi } = await generateCourseSyllabus({
      combinedText,
      sourceTitles: extractedSources.map((s) => s.title),
      requestedTitle,
      targetPersona,
      targetAudience,
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    const [createdCourse] = await db
      .insert(courses)
      .values({
        title: syllabus.title || requestedTitle || extractedSources[0].title,
        description: syllabus.description,
        domain: syllabus.domain || "Technical Fluency",
        targetPersona,
        targetAudience,
        accentToken: syllabus.accentToken || "emerald",
        isSample: false,
      })
      .returning();

    for (const src of extractedSources) {
      await db.insert(courseSources).values({
        courseId: createdCourse.id,
        sourceType: src.sourceType,
        title: src.title,
        origin: src.origin,
        rawText: src.rawText,
        chunks: src.chunks,
        wordCount: src.wordCount,
      });
    }

    const unitIdByOrder = new Map<number, number>();
    const insertedUnits = [];

    for (let i = 0; i < syllabus.units.length; i++) {
      const u = syllabus.units[i];
      const orderIndex = u.orderIndex || i + 1;
      const [inserted] = await db
        .insert(units)
        .values({
          courseId: createdCourse.id,
          orderIndex,
          title: u.title,
          summary: u.summary,
          laymanHook: u.laymanHook,
          technicalGoal: u.technicalGoal,
          sourceExcerpt: u.sourceExcerpt || "",
          isUnlocked: i === 0,
          masteryScore: 0,
        })
        .returning();
      unitIdByOrder.set(orderIndex, inserted.id);
      insertedUnits.push(inserted);
    }

    const now = new Date();
    for (const item of syllabus.lexicon) {
      const linkedUnitId =
        unitIdByOrder.get(item.unitOrderIndex) ?? insertedUnits[0]?.id ?? null;
      await db.insert(lexiconTerms).values({
        courseId: createdCourse.id,
        unitId: linkedUnitId,
        term: item.term,
        phoneticHint: item.phoneticHint || "",
        laymanEquivalent: item.laymanEquivalent,
        technicalDefinition: item.technicalDefinition,
        proUsageExample: item.proUsageExample,
        nextReviewAt: now,
      });
    }

    return NextResponse.json(
      {
        course: createdCourse,
        units: insertedUnits,
        sourcesAdded: extractedSources.length,
        lexiconCount: syllabus.lexicon.length,
        usedAi,
        warnings,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/courses error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to generate curriculum",
      },
      { status: 500 }
    );
  }
}
