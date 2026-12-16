import * as cheerio from "cheerio";
import mammoth from "mammoth";
import { extractText } from "unpdf";
import { YoutubeTranscript } from "youtube-transcript";
import type { SourceChunk, SourceType } from "./types";

export interface ExtractedSource {
  sourceType: SourceType;
  title: string;
  origin: string;
  rawText: string;
  chunks: SourceChunk[];
  wordCount: number;
}

export function cleanText(input: string): string {
  return input
    .replace(/\r\n/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[ \u00A0]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkText(
  rawText: string,
  sourceTitle: string,
  maxCharsPerChunk = 1800
): SourceChunk[] {
  const cleaned = cleanText(rawText);
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n{2,}/);
  const chunks: SourceChunk[] = [];
  let buffer = "";

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (buffer.length + trimmed.length + 2 > maxCharsPerChunk) {
      if (buffer) {
        chunks.push({
          index: chunks.length,
          sourceTitle,
          text: buffer.trim(),
        });
        buffer = "";
      }
      if (trimmed.length > maxCharsPerChunk) {
        for (let i = 0; i < trimmed.length; i += maxCharsPerChunk) {
          chunks.push({
            index: chunks.length,
            sourceTitle,
            text: trimmed.slice(i, i + maxCharsPerChunk).trim(),
          });
        }
      } else {
        buffer = trimmed;
      }
    } else {
      buffer = buffer ? `${buffer}\n\n${trimmed}` : trimmed;
    }
  }

  if (buffer.trim()) {
    chunks.push({
      index: chunks.length,
      sourceTitle,
      text: buffer.trim(),
    });
  }

  return chunks;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export async function extractFromUploadedFile(
  file: File
): Promise<ExtractedSource> {
  const fileName = file.name || "Uploaded Document";
  const lower = fileName.toLowerCase();
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  let rawText = "";

  if (lower.endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(arrayBuffer), {
      mergePages: true,
    });
    rawText = Array.isArray(text) ? text.join("\n\n") : String(text || "");
  } else if (lower.endsWith(".docx")) {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || "";
  } else if (
    lower.endsWith(".md") ||
    lower.endsWith(".markdown") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".json")
  ) {
    rawText = buffer.toString("utf-8");
  } else {
    throw new Error(
      `Unsupported file format for "${fileName}". Please upload PDF, DOCX, Markdown (.md), or TXT.`
    );
  }

  const cleaned = cleanText(rawText);
  if (cleaned.length < 40) {
    throw new Error(
      `Could not extract enough readable text from "${fileName}". If it is a scanned PDF, try pasting the text directly.`
    );
  }

  const title = fileName.replace(/\.[^.]+$/, "");
  return {
    sourceType: "file",
    title,
    origin: fileName,
    rawText: cleaned,
    chunks: chunkText(cleaned, title),
    wordCount: countWords(cleaned),
  };
}

interface UrlExtractionInternal {
  source: ExtractedSource;
  discoveredLinks: string[];
}

async function fetchAndParseUrl(rawUrl: string): Promise<UrlExtractionInternal> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are supported.");
  }

  const response = await fetch(parsed.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; Professional-Techlingo/1.0; +https://github.com/jarrettwhite41-jmw/Professional-Techlingo)",
      Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch URL (${response.status} ${response.statusText}): ${parsed.hostname}`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const body = await response.text();

  let title = parsed.hostname + parsed.pathname;
  let extracted = "";
  const discoveredLinks: string[] = [];

  if (contentType.includes("text/plain") || contentType.includes("markdown")) {
    extracted = body;
  } else {
    const $ = cheerio.load(body);
    const pageTitle =
      $("h1").first().text().trim() ||
      $("title").first().text().trim() ||
      parsed.hostname;
    title = pageTitle
      .replace(/Copy Markdown/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);

    // Collect same-origin documentation links before stripping nav/aside
    const seen = new Set<string>();
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("javascript:")) {
        return;
      }
      try {
        const resolved = new URL(href, parsed);
        resolved.hash = "";
        resolved.search = "";
        const normalized = resolved.toString().replace(/\/+$/, "");
        if (
          resolved.origin === parsed.origin &&
          !seen.has(normalized) &&
          !/\.(png|jpg|jpeg|gif|svg|pdf|zip|css|js|ico|webp)$/i.test(resolved.pathname)
        ) {
          seen.add(normalized);
          discoveredLinks.push(resolved.toString());
        }
      } catch {
        // ignore invalid href
      }
    });

    $(
      "script, style, noscript, svg, nav, footer, header, aside, iframe, form, button, [aria-hidden='true']"
    ).remove();

    const mainEl = $("article, main, [role='main']").first();
    const container = mainEl.length ? mainEl : $("body");

    const blocks: string[] = [];
    container.find("h1, h2, h3, h4, p, li, pre, blockquote, td").each((_, el) => {
      const txt = $(el)
        .text()
        .replace(/Copy Markdown\s*Copied!?/gi, "")
        .replace(/\bCopy Markdown\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      if (txt.length > 20) {
        blocks.push(txt);
      }
    });

    extracted = blocks.length > 0 ? blocks.join("\n\n") : container.text();
  }

  const cleaned = cleanText(extracted);
  if (cleaned.length < 60) {
    throw new Error(
      `The page at ${parsed.hostname} did not expose enough readable text (it may require JavaScript rendering or authentication). Try pasting the content directly.`
    );
  }

  return {
    source: {
      sourceType: "url",
      title,
      origin: parsed.toString(),
      rawText: cleaned,
      chunks: chunkText(cleaned, title),
      wordCount: countWords(cleaned),
    },
    discoveredLinks,
  };
}

export async function extractFromUrl(rawUrl: string): Promise<ExtractedSource> {
  const { source } = await fetchAndParseUrl(rawUrl);
  return source;
}

/**
 * Crawls a documentation section starting from seedUrl, discovering sibling pages
 * that share the same URL path prefix (e.g. /docs/foundry/ontology/...).
 * Fetches up to maxPages (capped at 6 per seed for fast Vercel serverless execution).
 */
export async function crawlDocsSection(
  seedUrl: string,
  maxPages = 4
): Promise<ExtractedSource[]> {
  const limit = Math.max(1, Math.min(10, maxPages));
  const first = await fetchAndParseUrl(seedUrl);
  const results: ExtractedSource[] = [first.source];
  if (limit === 1) return results;

  const parsedSeed = new URL(seedUrl.trim());
  const segments = parsedSeed.pathname.split("/").filter(Boolean);
  // Section prefix: drop the final page slug if there are >= 2 path segments
  // e.g. /docs/foundry/ontology/overview/ -> /docs/foundry/ontology/
  const sectionPrefix =
    segments.length >= 2
      ? `/${segments.slice(0, -1).join("/")}/`
      : `/${segments.join("/")}`;

  const seedNorm = parsedSeed.toString().replace(/\/+$/, "");
  const candidates = first.discoveredLinks
    .filter((link) => {
      try {
        const u = new URL(link);
        const norm = u.toString().replace(/\/+$/, "");
        return (
          norm !== seedNorm &&
          u.origin === parsedSeed.origin &&
          u.pathname.startsWith(sectionPrefix)
        );
      } catch {
        return false;
      }
    })
    .slice(0, limit - 1);

  if (candidates.length === 0) {
    return results;
  }

  const settled = await Promise.allSettled(
    candidates.map((url) => fetchAndParseUrl(url))
  );

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      results.push(outcome.value.source);
    }
  }

  return results;
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.hostname.includes("youtu.be")) {
      return parsed.pathname.slice(1).split("/")[0] || null;
    }
    if (parsed.searchParams.has("v")) {
      return parsed.searchParams.get("v");
    }
    const match = parsed.pathname.match(/\/(embed|shorts|live)\/([^/?]+)/);
    if (match?.[2]) return match[2];
    return null;
  } catch {
    return null;
  }
}

export async function extractFromYouTube(
  rawUrl: string
): Promise<ExtractedSource> {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    throw new Error(
      `Could not parse a YouTube video ID from "${rawUrl}". Please provide a standard youtube.com or youtu.be link.`
    );
  }

  let title = `YouTube Transcript (${videoId})`;
  try {
    const oembedRes = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
        videoId
      )}&format=json`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (oembedRes.ok) {
      const meta = (await oembedRes.json()) as {
        title?: string;
        author_name?: string;
      };
      if (meta.title) {
        title = meta.author_name
          ? `${meta.title} — ${meta.author_name}`
          : meta.title;
      }
    }
  } catch {
    // Non-fatal metadata fallback
  }

  let segments: Array<{ text: string }> = [];
  try {
    segments = await YoutubeTranscript.fetchTranscript(videoId);
  } catch {
    throw new Error(
      `Unable to fetch captions for YouTube video "${title}". The video may have transcripts disabled or region-restricted—you can paste the transcript in the Raw Text tab instead.`
    );
  }

  const joined = cleanText(
    segments
      .map((s) => s.text.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'))
      .join(" ")
  );

  if (joined.length < 60) {
    throw new Error(
      `YouTube transcript for "${title}" was too short to build a curriculum.`
    );
  }

  return {
    sourceType: "youtube",
    title,
    origin: `https://www.youtube.com/watch?v=${videoId}`,
    rawText: joined,
    chunks: chunkText(joined, title),
    wordCount: countWords(joined),
  };
}

export function extractFromRawText(
  text: string,
  title = "Pasted Notes & Material"
): ExtractedSource {
  const cleaned = cleanText(text);
  if (cleaned.length < 40) {
    throw new Error("Please provide at least a short paragraph of source material.");
  }
  const cleanTitle = title.trim() || "Pasted Notes & Material";
  return {
    sourceType: "text",
    title: cleanTitle,
    origin: "Direct Text Input",
    rawText: cleaned,
    chunks: chunkText(cleaned, cleanTitle),
    wordCount: countWords(cleaned),
  };
}
