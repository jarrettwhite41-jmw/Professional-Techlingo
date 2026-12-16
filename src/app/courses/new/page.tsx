"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BookMarked,
  FileText,
  Globe,
  Layers,
  Loader2,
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

export default function NewCoursePage() {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [selectedPreset, setSelectedPreset] = useState(PERSONA_PRESETS[0].id);
  const [targetPersona, setTargetPersona] = useState(PERSONA_PRESETS[0].role);
  const [targetAudience, setTargetAudience] = useState(
    PERSONA_PRESETS[0].audience
  );

  const [files, setFiles] = useState<File[]>([]);
  const [urlsText, setUrlsText] = useState("");
  const [crawlSection, setCrawlSection] = useState(false);
  const [maxCrawlPages, setMaxCrawlPages] = useState(4);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [youtubeText, setYoutubeText] = useState("");
  const [rawTextTitle, setRawTextTitle] = useState("");
  const [rawText, setRawText] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const found = PERSONA_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setTargetPersona(found.role);
      setTargetAudience(found.audience);
    }
  };

  const handleApplyPalantirTrack = (track: DocsTrackPreset) => {
    setActiveTrackId(track.id);
    setTitle(track.suggestedTitle);
    setUrlsText(track.urls.join("\n"));
    setCrawlSection(true);
    setMaxCrawlPages(4);
    handleSelectPreset(track.recommendedPersonaId);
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

    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("targetPersona", targetPersona);
      fd.append("targetAudience", targetAudience);
      fd.append("urls", urlsText);
      fd.append("crawlSection", String(crawlSection));
      fd.append("maxCrawlPages", String(maxCrawlPages));
      fd.append("youtubeUrls", youtubeText);
      fd.append("rawTextTitle", rawTextTitle);
      fd.append("rawText", rawText);
      for (const file of files) {
        fd.append("files", file);
      }

      const res = await apiFetch("/api/courses", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        course?: { id: number };
        error?: string;
      };

      if (!res.ok || !json.course) {
        throw new Error(json.error || "Could not create curriculum");
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to build curriculum"
      );
      setIsGenerating(false);
    }
  };

  const urlCount = urlsText
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean).length;

  const sourceCount =
    files.length +
    urlCount +
    youtubeText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean).length +
    (rawText.trim().length >= 40 ? 1 : 0);

  return (
    <AppShell>
      <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Create Fluency Course
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Combine documents, documentation sections (including Palantir Foundry,
            AIP, Ontology &amp; Apollo), YouTube talks, and raw notes into one
            structured Layman → Professional curriculum.
          </p>
        </div>

        {/* Step 1: Persona & Target Register */}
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
              placeholder="e.g. Palantir Ontology & Operational Decision-Making Fluency"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
            />
          </div>
        </section>

        {/* Step 2: Multi-Source Ingestion */}
        <section className="studio-card rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight">
                2. Add Source Material (Combine 1 or More)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Phase 1 extracts chunks into Postgres and immediately builds your
                Syllabus &amp; Lexicon.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              {sourceCount} ready
            </span>
          </div>

          {/* Curated Palantir Docs Quick-Import */}
          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-[var(--accent-emerald)]" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Palantir Documentation Quick-Import
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Pulls live public docs from palantir.com/docs
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {PALANTIR_DOC_TRACKS.map((track) => {
                const selected = activeTrackId === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    id={`preset-${track.id}`}
                    onClick={() => handleApplyPalantirTrack(track)}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      selected
                        ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                        : "bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold truncate">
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
            <label
              htmlFor="source-urls"
              className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--accent-sky)]" />
              Web Page / Documentation URLs (one per line)
            </label>
            <textarea
              id="source-urls"
              rows={3}
              value={urlsText}
              onChange={(e) => {
                setActiveTrackId(null);
                setUrlsText(e.target.value);
              }}
              placeholder="https://palantir.com/docs/foundry/ontology/overview/"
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
                  </select>
                </div>
              )}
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
              className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors text-center"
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
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste technical documentation, architecture notes, RFC excerpts, or Copy-Markdown from Palantir docs here..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm leading-relaxed"
            />
          </div>
        </section>

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="submit"
            id="generate-curriculum-btn"
            disabled={isGenerating || sourceCount === 0}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-45 hover:opacity-95"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {crawlSection
                  ? "Crawling Docs Section & Building Syllabus..."
                  : "Ingesting Sources & Building Syllabus..."}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate Fluency Curriculum
              </>
            )}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
