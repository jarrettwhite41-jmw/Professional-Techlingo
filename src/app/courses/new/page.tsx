"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  FileText,
  Globe,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  StickyNote,
  Upload,
  Video,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PERSONA_PRESETS } from "@/lib/types";
import { PALANTIR_DOC_TRACKS, type DocsTrackPreset } from "@/lib/palantir-tracks";
import { apiFetch } from "@/lib/client-audio";

type CourseDepth = "auto" | "compact" | "deep" | "mega";

const DEPTH_OPTIONS: Array<{
  id: CourseDepth;
  label: string;
  desc: string;
}> = [
  {
    id: "auto",
    label: "Auto-Scale",
    desc: "Scales Days automatically (~1–1.5 Days per source, up to 30+ Days)",
  },
  {
    id: "compact",
    label: "Compact (4–5 Days)",
    desc: "Tight 1-week synthesis across all pasted sources",
  },
  {
    id: "deep",
    label: "Deep (10–15 Days)",
    desc: "2–3 weeks of progressive daily building blocks",
  },
  {
    id: "mega",
    label: "Mega (20–30 Days)",
    desc: "Full multi-week mastery track built in cumulative waves",
  },
];

interface ExistingCourseInfo {
  id: number;
  title: string;
  domain: string;
  targetPersona: string;
  targetAudience: string;
  unitCount: number;
  sourceCount: number;
  termCount: number;
}

interface BuildProgress {
  phase: "init" | "ingesting" | "synthesizing" | "done" | "error";
  label: string;
  percent: number;
  ingestedSources: number;
  totalWords: number;
  wavesCompleted: number;
  totalWaves: number;
  daysCreated: number;
  termsCreated: number;
  warnings: string[];
  courseId: number | null;
  lastModelUsed?: string;
}

function parseUrlLines(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const key = trimmed.replace(/\/+$/, "").toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function planSynthesisWaves(
  sourceIds: number[],
  depth: CourseDepth
): Array<{ sourceIds: number[]; targetUnitsCount: number }> {
  const n = sourceIds.length;
  if (n === 0) return [];

  let desiredTotalUnits: number;
  switch (depth) {
    case "compact":
      desiredTotalUnits = Math.min(5, Math.max(3, n));
      break;
    case "deep":
      desiredTotalUnits = Math.max(8, Math.min(15, Math.max(10, Math.round(n * 1.4))));
      break;
    case "mega":
      desiredTotalUnits = Math.max(15, Math.min(32, Math.max(20, Math.round(n * 1.8))));
      break;
    case "auto":
    default:
      if (n <= 3) desiredTotalUnits = 4;
      else if (n <= 6) desiredTotalUnits = Math.min(8, Math.max(5, n));
      else desiredTotalUnits = Math.min(30, Math.max(8, Math.round(n * 1.2)));
      break;
  }

  // Cap each wave to <= 5 units and <= 5 sources so every Gemini call stays fast & balanced
  const numWaves = Math.max(
    1,
    Math.ceil(desiredTotalUnits / 5),
    Math.ceil(n / 5)
  );
  const cappedWaves = Math.min(numWaves, 8);

  const waves: Array<{ sourceIds: number[]; targetUnitsCount: number }> = [];
  const baseUnits = Math.floor(desiredTotalUnits / cappedWaves);
  let remainderUnits = desiredTotalUnits % cappedWaves;

  for (let w = 0; w < cappedWaves; w++) {
    const startIdx = Math.floor((w * n) / cappedWaves);
    const endIdx = Math.max(
      startIdx + 1,
      Math.floor(((w + 1) * n) / cappedWaves)
    );
    const slice = sourceIds.slice(startIdx, Math.min(n, endIdx));
    const effectiveSlice = slice.length > 0 ? slice : [sourceIds[w % n]];
    const unitsForWave = Math.max(
      1,
      Math.min(5, baseUnits + (remainderUnits > 0 ? 1 : 0))
    );
    if (remainderUnits > 0) remainderUnits -= 1;

    waves.push({
      sourceIds: effectiveSlice,
      targetUnitsCount: unitsForWave,
    });
  }

  return waves;
}

function NewCourseBuilderInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const expandParam = searchParams.get("expand");
  const expandCourseId = expandParam ? Number(expandParam) : null;

  const [existingCourse, setExistingCourse] = useState<ExistingCourseInfo | null>(
    null
  );
  const [loadingExpand, setLoadingExpand] = useState(Boolean(expandCourseId));

  const [title, setTitle] = useState("");
  const [selectedPreset, setSelectedPreset] = useState(PERSONA_PRESETS[0].id);
  const [targetPersona, setTargetPersona] = useState(PERSONA_PRESETS[0].role);
  const [targetAudience, setTargetAudience] = useState(
    PERSONA_PRESETS[0].audience
  );
  const [depth, setDepth] = useState<CourseDepth>("auto");

  const [files, setFiles] = useState<File[]>([]);
  const [urlsText, setUrlsText] = useState("");
  const [crawlSection, setCrawlSection] = useState(false);
  const [maxCrawlPages, setMaxCrawlPages] = useState(4);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [youtubeText, setYoutubeText] = useState("");
  const [rawTextTitle, setRawTextTitle] = useState("");
  const [rawText, setRawText] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load existing course metadata when in Expand Course mode
  useEffect(() => {
    if (!expandCourseId || !Number.isInteger(expandCourseId)) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch(`/api/courses/${expandCourseId}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          course: {
            id: number;
            title: string;
            domain: string;
            targetPersona: string;
            targetAudience: string;
          };
          units: Array<{ id: number }>;
          sources: Array<{ id: number }>;
          lexicon: Array<{ id: number }>;
        };
        if (!active) return;
        setExistingCourse({
          id: json.course.id,
          title: json.course.title,
          domain: json.course.domain,
          targetPersona: json.course.targetPersona,
          targetAudience: json.course.targetAudience,
          unitCount: json.units.length,
          sourceCount: json.sources.length,
          termCount: json.lexicon.length,
        });
        setTitle(json.course.title);
        setTargetPersona(json.course.targetPersona);
        setTargetAudience(json.course.targetAudience);
      } finally {
        if (active) setLoadingExpand(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [expandCourseId]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const found = PERSONA_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setTargetPersona(found.role);
      setTargetAudience(found.audience);
    }
  };

  // Stackable Palantir track toggles — lets you combine multiple tracks into a mega-course!
  const handleTogglePalantirTrack = (track: DocsTrackPreset) => {
    const isAlreadySelected = selectedTrackIds.includes(track.id);
    const currentUrls = parseUrlLines(urlsText);
    const trackUrlSet = new Set(
      track.urls.map((u) => u.replace(/\/+$/, "").toLowerCase())
    );

    if (isAlreadySelected) {
      const nextIds = selectedTrackIds.filter((id) => id !== track.id);
      setSelectedTrackIds(nextIds);
      const filtered = currentUrls.filter(
        (u) => !trackUrlSet.has(u.replace(/\/+$/, "").toLowerCase())
      );
      setUrlsText(filtered.join("\n"));
    } else {
      const nextIds = [...selectedTrackIds, track.id];
      setSelectedTrackIds(nextIds);
      const merged = parseUrlLines([...currentUrls, ...track.urls].join("\n"));
      setUrlsText(merged.join("\n"));
      setCrawlSection(true);
      if (!existingCourse) {
        if (nextIds.length === 1 && !title.trim()) {
          setTitle(track.suggestedTitle);
        } else if (nextIds.length >= 2) {
          setTitle("Palantir Foundry, Ontology & AIP Complete Mastery");
        }
        handleSelectPreset(track.recommendedPersonaId);
      }
    }
  };

  const handleLoadAllPalantirTracks = () => {
    const allIds = PALANTIR_DOC_TRACKS.map((t) => t.id);
    const allUrls = parseUrlLines(
      [...parseUrlLines(urlsText), ...PALANTIR_DOC_TRACKS.flatMap((t) => t.urls)].join(
        "\n"
      )
    );
    setSelectedTrackIds(allIds);
    setUrlsText(allUrls.join("\n"));
    setCrawlSection(true);
    setMaxCrawlPages(4);
    setDepth("mega");
    if (!existingCourse) {
      setTitle("Palantir Platform Complete Mastery (Foundry, Ontology, AIP & Apollo)");
      handleSelectPreset("fde");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length > 0) {
      setFiles((prev) => [...prev, ...incoming]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsGenerating(true);

    const parsedUrls = parseUrlLines(urlsText);
    const parsedYt = parseUrlLines(youtubeText);
    const hasRawText = rawText.trim().length >= 40;

    const allWarnings: string[] = [];
    const newlyIngestedIds: number[] = [];
    let totalWords = 0;
    let activeCourseId: number | null = existingCourse?.id ?? null;

    try {
      // PHASE A: Initialize course shell if creating new
      if (!activeCourseId) {
        setProgress({
          phase: "init",
          label: "Initializing course workspace in database...",
          percent: 5,
          ingestedSources: 0,
          totalWords: 0,
          wavesCompleted: 0,
          totalWaves: 1,
          daysCreated: 0,
          termsCreated: 0,
          warnings: [],
          courseId: null,
        });

        const initRes = await apiFetch("/api/courses/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim() || undefined,
            targetPersona,
            targetAudience,
          }),
        });
        const initJson = (await initRes.json()) as {
          course?: { id: number };
          error?: string;
        };
        if (!initRes.ok || !initJson.course) {
          throw new Error(initJson.error || "Could not initialize course");
        }
        activeCourseId = initJson.course.id;
      }

      // PHASE B: Batched Source Ingestion (Files/Notes/YouTube + URL batches of 2-3)
      const urlBatchSize = crawlSection ? 2 : 3;
      const urlBatches: string[][] = [];
      for (let i = 0; i < parsedUrls.length; i += urlBatchSize) {
        urlBatches.push(parsedUrls.slice(i, i + urlBatchSize));
      }
      const hasNonUrlBatch = files.length > 0 || parsedYt.length > 0 || hasRawText;
      const totalIngestBatches = urlBatches.length + (hasNonUrlBatch ? 1 : 0);
      let completedIngestBatches = 0;

      // B1: Files, YouTube, and raw text first
      if (hasNonUrlBatch) {
        setProgress({
          phase: "ingesting",
          label: "Ingesting uploaded documents, transcripts & notes...",
          percent: 12,
          ingestedSources: newlyIngestedIds.length,
          totalWords,
          wavesCompleted: 0,
          totalWaves: 1,
          daysCreated: 0,
          termsCreated: 0,
          warnings: [...allWarnings],
          courseId: activeCourseId,
        });

        const fd = new FormData();
        if (parsedYt.length > 0) fd.append("youtubeUrls", parsedYt.join("\n"));
        if (hasRawText) {
          fd.append("rawText", rawText);
          fd.append("rawTextTitle", rawTextTitle);
        }
        for (const file of files) {
          fd.append("files", file);
        }

        const res = await apiFetch(`/api/courses/${activeCourseId}/sources`, {
          method: "POST",
          body: fd,
        });
        const json = (await res.json()) as {
          added?: Array<{ id: number; wordCount: number }>;
          warnings?: string[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || "Failed to ingest uploaded files/notes");
        }
        for (const item of json.added || []) {
          newlyIngestedIds.push(item.id);
          totalWords += item.wordCount || 0;
        }
        if (json.warnings?.length) allWarnings.push(...json.warnings);
        completedIngestBatches += 1;
      }

      // B2: URL batches (safe for 10, 30, 50+ URLs on Vercel!)
      for (let bIdx = 0; bIdx < urlBatches.length; bIdx++) {
        const batch = urlBatches[bIdx];
        const startUrlNum = bIdx * urlBatchSize + 1;
        const endUrlNum = Math.min(parsedUrls.length, startUrlNum + batch.length - 1);
        const pct = Math.round(
          10 + ((completedIngestBatches / Math.max(1, totalIngestBatches)) * 40)
        );

        setProgress({
          phase: "ingesting",
          label: crawlSection
            ? `Crawling URL batch ${startUrlNum}–${endUrlNum} of ${parsedUrls.length} (+ sibling sub-pages)...`
            : `Fetching URLs ${startUrlNum}–${endUrlNum} of ${parsedUrls.length}...`,
          percent: pct,
          ingestedSources: newlyIngestedIds.length,
          totalWords,
          wavesCompleted: 0,
          totalWaves: 1,
          daysCreated: 0,
          termsCreated: 0,
          warnings: [...allWarnings],
          courseId: activeCourseId,
        });

        const res = await apiFetch(`/api/courses/${activeCourseId}/sources`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            urls: batch,
            crawlSection,
            maxCrawlPages,
          }),
        });
        const json = (await res.json()) as {
          added?: Array<{ id: number; wordCount: number }>;
          warnings?: string[];
          error?: string;
        };
        if (!res.ok) {
          allWarnings.push(json.error || `Batch ${bIdx + 1} failed`);
        } else {
          for (const item of json.added || []) {
            newlyIngestedIds.push(item.id);
            totalWords += item.wordCount || 0;
          }
          if (json.warnings?.length) allWarnings.push(...json.warnings);
        }
        completedIngestBatches += 1;
      }

      if (newlyIngestedIds.length === 0) {
        throw new Error(
          allWarnings[0] ||
            "No new readable sources could be extracted (check URLs or duplicates)."
        );
      }

      // PHASE C: Wave-Based Cumulative Syllabus Synthesis (with automatic 503/timeout retry)
      const waves = planSynthesisWaves(newlyIngestedIds, depth);
      let daysCreated = 0;
      let termsCreated = 0;
      let lastModelUsed: string | undefined;

      for (let wIdx = 0; wIdx < waves.length; wIdx++) {
        const wave = waves[wIdx];
        const nextDayStart = (existingCourse?.unitCount ?? 0) + daysCreated + 1;
        const nextDayEnd = nextDayStart + wave.targetUnitsCount - 1;
        const pct = Math.round(52 + (wIdx / Math.max(1, waves.length)) * 45);

        let synthJson: {
          newUnits?: Array<{ id: number }>;
          newLexiconCount?: number;
          modelUsed?: string;
          error?: string;
        } | null = null;
        let lastErrMsg = `Failed while building Wave ${wIdx + 1}`;

        for (let attempt = 1; attempt <= 2; attempt++) {
          setProgress({
            phase: "synthesizing",
            label:
              attempt === 1
                ? `Building Wave ${wIdx + 1} of ${waves.length} · Designing Days ${nextDayStart}–${nextDayEnd}...`
                : `High demand on Wave ${wIdx + 1} — retrying with backup model (attempt 2/2)...`,
            percent: pct,
            ingestedSources: newlyIngestedIds.length,
            totalWords,
            wavesCompleted: wIdx,
            totalWaves: waves.length,
            daysCreated,
            termsCreated,
            warnings: [...allWarnings],
            courseId: activeCourseId,
            lastModelUsed,
          });

          try {
            const synthRes = await apiFetch(
              `/api/courses/${activeCourseId}/synthesize`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sourceIds: wave.sourceIds,
                  targetUnitsCount: wave.targetUnitsCount,
                  requestedTitle: title.trim() || undefined,
                  isFirstWave: !existingCourse && wIdx === 0,
                  waveNumber: wIdx + 1,
                  totalWaves: waves.length,
                }),
              }
            );

            const parsed = (await synthRes.json().catch(() => ({}))) as {
              newUnits?: Array<{ id: number }>;
              newLexiconCount?: number;
              modelUsed?: string;
              error?: string;
            };

            if (synthRes.ok) {
              synthJson = parsed;
              break;
            }
            lastErrMsg =
              parsed.error ||
              `Wave ${wIdx + 1} returned HTTP ${synthRes.status}`;
          } catch (waveErr) {
            lastErrMsg =
              waveErr instanceof Error
                ? waveErr.message
                : `Wave ${wIdx + 1} network timeout`;
          }

          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 2000));
          }
        }

        if (!synthJson) {
          throw new Error(lastErrMsg);
        }

        daysCreated += synthJson.newUnits?.length || 0;
        termsCreated += synthJson.newLexiconCount || 0;
        if (synthJson.modelUsed) lastModelUsed = synthJson.modelUsed;
      }

      setProgress({
        phase: "done",
        label: existingCourse
          ? `Expanded "${existingCourse.title}" with +${daysCreated} new Days & +${termsCreated} phrases!`
          : `Curriculum Ready! Built ${daysCreated} cumulative Days & ${termsCreated} building-block phrases.`,
        percent: 100,
        ingestedSources: newlyIngestedIds.length,
        totalWords,
        wavesCompleted: waves.length,
        totalWaves: waves.length,
        daysCreated,
        termsCreated,
        warnings: [...allWarnings],
        courseId: activeCourseId,
        lastModelUsed,
      });

      setTimeout(() => {
        router.push("/");
        router.refresh();
      }, 900);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to build curriculum"
      );
      setProgress((prev) =>
        prev ? { ...prev, phase: "error", courseId: activeCourseId } : null
      );
      setIsGenerating(false);
    }
  };

  const urlList = parseUrlLines(urlsText);
  const ytCount = parseUrlLines(youtubeText).length;
  const sourceCount =
    files.length +
    urlList.length +
    ytCount +
    (rawText.trim().length >= 40 ? 1 : 0);

  const estimatedPages =
    urlList.length * (crawlSection ? maxCrawlPages : 1) +
    files.length +
    ytCount +
    (rawText.trim().length >= 40 ? 1 : 0);

  return (
    <AppShell>
      <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
            <Layers className="w-3.5 h-3.5" />
            {existingCourse ? "Expand Existing Course" : "Batched Mega-Course Builder"}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
            {existingCourse
              ? `Add Sources to "${existingCourse.title}"`
              : "Create Multi-Source Fluency Course"}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {existingCourse
              ? `Currently ${existingCourse.unitCount} Days · ${existingCourse.sourceCount} sources · ${existingCourse.termCount} lexicon phrases. Any new URLs, docs, or tracks you add will seamlessly continue from Day ${existingCourse.unitCount + 1}.`
              : "Load 1 URL or 50+ URLs, stack multiple Palantir doc tracks, and mix PDFs/YouTube/notes. Sources ingest in live batches and synthesize in cumulative waves—zero timeouts, zero dropped pages."}
          </p>
        </div>

        {loadingExpand && (
          <div className="h-24 rounded-2xl studio-surface animate-pulse" />
        )}

        {/* Step 1: Persona & Target Register (hidden when expanding an existing course) */}
        {!existingCourse && !loadingExpand && (
          <section className="studio-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold tracking-tight">
                1. Target Professional Register
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Choose how you want to sound when speaking about this material.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {PERSONA_PRESETS.map((preset) => {
                const active = selectedPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      active
                        ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                        : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span className="block text-xs font-bold">{preset.label}</span>
                    <span className="block text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="target-persona"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Your Target Role (Custom editable)
                </label>
                <input
                  id="target-persona"
                  type="text"
                  value={targetPersona}
                  onChange={(e) => {
                    setSelectedPreset("custom");
                    setTargetPersona(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="target-audience"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  Target Audience
                </label>
                <input
                  id="target-audience"
                  type="text"
                  value={targetAudience}
                  onChange={(e) => {
                    setSelectedPreset("custom");
                    setTargetAudience(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="course-title"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Course Title (Optional — auto-generated from sources if blank)
              </label>
              <input
                id="course-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Palantir Platform Complete Mastery"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
              />
            </div>
          </section>
        )}

        {/* Step 2: Multi-Source Ingestion */}
        <section className="studio-card rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight">
                {existingCourse
                  ? "1. Add New Sources (URLs, Tracks, Files, Notes)"
                  : "2. Load Sources (No Page Cap — Stack As Many As You Want)"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                URLs ingest in parallel batches of 2–3 and save directly into
                Postgres before cumulative wave synthesis.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              {sourceCount} queued {crawlSection && urlList.length > 0 ? `(up to ~${estimatedPages} pages)` : ""}
            </span>
          </div>

          {/* Stackable Curated Palantir Docs Quick-Import */}
          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-[var(--accent-emerald)]" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Palantir Docs Quick-Import (Click Multiple to Stack)
                </span>
              </div>
              <button
                type="button"
                id="load-all-palantir-tracks"
                onClick={handleLoadAllPalantirTracks}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] hover:opacity-90"
              >
                <Plus className="w-3 h-3" /> Stack All 7 Tracks (Mega-Course)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {PALANTIR_DOC_TRACKS.map((track) => {
                const selected = selectedTrackIds.includes(track.id);
                return (
                  <button
                    key={track.id}
                    type="button"
                    id={`preset-${track.id}`}
                    onClick={() => handleTogglePalantirTrack(track)}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      selected
                        ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                        : "bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold truncate">
                        {selected ? "✓ " : ""}
                        {track.label}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--accent-emerald)]">
                        {track.badge}
                      </span>
                    </div>
                    <span className="block text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2 leading-snug">
                      {track.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Web / Documentation URLs + Section Crawler */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="source-urls"
                className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
              >
                <Globe className="w-3.5 h-3.5 text-[var(--accent-sky)]" />
                Web Page / Documentation URLs (one per line — 1 to 100+ URLs)
              </label>
              {urlList.length > 0 && (
                <span className="font-mono text-[11px] font-semibold text-[var(--accent-sky)]">
                  {urlList.length} unique URL{urlList.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <textarea
              id="source-urls"
              rows={5}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              placeholder={"https://palantir.com/docs/foundry/ontology/overview/\nhttps://palantir.com/docs/foundry/aip/overview/\n(Paste as many documentation URLs as you want, one per line)"}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-xs sm:text-sm font-mono"
            />

            <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                <input
                  id="crawl-section-toggle"
                  type="checkbox"
                  checked={crawlSection}
                  onChange={(e) => setCrawlSection(e.target.checked)}
                  className="w-4 h-4 accent-teal-600 rounded"
                />
                <Layers className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                <span>
                  Auto-crawl sibling sub-pages in each docs section
                </span>
              </label>

              {crawlSection && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[var(--text-muted)]">Pages/seed:</span>
                  <select
                    id="max-crawl-pages"
                    value={maxCrawlPages}
                    onChange={(e) => setMaxCrawlPages(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-xs"
                  >
                    <option value={2}>2</option>
                    <option value={4}>4</option>
                    <option value={6}>6</option>
                    <option value={8}>8</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Course Depth / Scale Selector */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {existingCourse
                ? "New Days to Append From These Sources"
                : "Course Size & Cumulative Pacing"}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {DEPTH_OPTIONS.map((opt) => {
                const active = depth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={`course-depth-${opt.id}`}
                    onClick={() => setDepth(opt.id)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      active
                        ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                        : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span className="block text-xs font-bold">{opt.label}</span>
                    <span className="block text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* File Uploads */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <FileText className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
              Document Uploads (PDF, DOCX, Markdown, TXT)
            </label>
            <label
              htmlFor="file-upload-input"
              className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors text-center"
            >
              <Upload className="w-5 h-5 text-[var(--accent-emerald)]" />
              <span className="text-sm font-semibold">
                Click to select one or more documents
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                Supports .pdf, .docx, .md, and .txt files
              </span>
              <input
                id="file-upload-input"
                type="file"
                multiple
                accept=".pdf,.docx,.md,.markdown,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {files.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {files.map((file, idx) => (
                  <span
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium"
                  >
                    <FileText className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                    {file.name}
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="text-[var(--text-muted)] hover:text-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* YouTube Transcript URLs */}
          <div className="space-y-1.5">
            <label
              htmlFor="source-youtube"
              className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              <Video className="w-3.5 h-3.5 text-rose-500" />
              YouTube Talks / Podcasts (one link per line)
            </label>
            <textarea
              id="source-youtube"
              rows={2}
              value={youtubeText}
              onChange={(e) => setYoutubeText(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm font-mono"
            />
          </div>

          {/* Raw Text / Notes Paste */}
          <div className="space-y-2">
            <label
              htmlFor="source-raw-text"
              className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              <StickyNote className="w-3.5 h-3.5 text-amber-500" />
              Raw Text / Specs / Meeting Notes
            </label>
            <input
              type="text"
              value={rawTextTitle}
              onChange={(e) => setRawTextTitle(e.target.value)}
              placeholder="Optional note title (e.g. Q3 RFC Design Doc)"
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-xs"
            />
            <textarea
              id="source-raw-text"
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste technical documentation, architecture notes, RFC excerpts, or Copy-Markdown from Palantir docs here..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm leading-relaxed"
            />
          </div>
        </section>

        {/* Live Batched Ingestion & Wave Synthesis Progress Card */}
        {progress && (
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                {progress.phase === "done" ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-emerald)] shrink-0" />
                ) : progress.phase === "error" ? (
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-emerald)] shrink-0" />
                )}
                <span>{progress.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {progress.lastModelUsed && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                    {progress.lastModelUsed}
                  </span>
                )}
                <span className="font-mono text-xs font-bold text-[var(--accent-emerald)]">
                  {progress.percent}%
                </span>
              </div>
            </div>

            <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-emerald)] transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                  Pages Saved
                </span>
                <span className="font-mono font-bold text-sm">
                  {progress.ingestedSources}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                  Words Extracted
                </span>
                <span className="font-mono font-bold text-sm">
                  {progress.totalWords.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                  Days Built
                </span>
                <span className="font-mono font-bold text-sm text-[var(--accent-emerald)]">
                  +{progress.daysCreated}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block text-[10px] uppercase text-[var(--text-muted)]">
                  New Phrases
                </span>
                <span className="font-mono font-bold text-sm text-[var(--accent-sky)]">
                  +{progress.termsCreated}
                </span>
              </div>
            </div>

            {progress.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <strong className="block">
                  Skipped {progress.warnings.length} unreachable page
                  {progress.warnings.length === 1 ? "" : "s"} (course continued cleanly):
                </strong>
                <p className="line-clamp-2 opacity-90">
                  {progress.warnings.slice(0, 3).join(" · ")}
                </p>
              </div>
            )}

            {progress.phase === "error" && progress.courseId && progress.daysCreated > 0 && (
              <div className="flex justify-end">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-emerald)] hover:underline"
                >
                  Open Course With {progress.daysCreated} Days Built So Far
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          {existingCourse && (
            <Link
              href="/"
              className="px-4 py-3 rounded-xl text-sm font-semibold studio-surface"
            >
              Cancel
            </Link>
          )}
          <button
            type="submit"
            id="generate-curriculum-btn"
            disabled={isGenerating || sourceCount === 0}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-45 hover:opacity-95"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Building Batched Fluency Track...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {existingCourse
                  ? `Expand Course (+${sourceCount} Source${sourceCount === 1 ? "" : "s"})`
                  : "Generate Fluency Curriculum"}
              </>
            )}
          </button>
        </div>
      </form>
    </AppShell>
  );
}

export default function NewCoursePage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="h-64 rounded-2xl studio-surface animate-pulse max-w-3xl" />
        </AppShell>
      }
    >
      <NewCourseBuilderInner />
    </Suspense>
  );
}
