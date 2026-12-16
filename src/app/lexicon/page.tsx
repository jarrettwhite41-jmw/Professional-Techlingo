"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, Search, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, speakText } from "@/lib/client-audio";
import type { MemoryStrength } from "@/lib/srs";

interface LexiconItem {
  id: number;
  courseId: number;
  term: string;
  phoneticHint: string;
  laymanEquivalent: string;
  technicalDefinition: string;
  proUsageExample: string;
  masteryLevel: number;
  courseTitle: string;
  courseDomain: string;
  memoryStrength?: MemoryStrength;
}

function memoryBadgeStyle(status?: MemoryStrength["status"]): string {
  switch (status) {
    case "strong":
      return "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border-teal-500/30";
    case "fading":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30";
    case "overdue":
      return "bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/30";
    default:
      return "bg-[var(--accent-sky-soft)] text-[var(--accent-sky)] border-sky-500/30";
  }
}

export default function LexiconPage() {
  const [terms, setTerms] = useState<LexiconItem[]>([]);
  const [courses, setCourses] = useState<
    Array<{ id: number; title: string; domain: string }>
  >([]);
  const [query, setQuery] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<string>("");
  const [sortMode, setSortMode] = useState<"decay" | "alpha">("decay");
  const [loading, setLoading] = useState(true);

  const loadLexicon = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (selectedCourse) params.set("courseId", selectedCourse);
      params.set("sort", sortMode);
      const res = await apiFetch(`/api/lexicon?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        terms?: LexiconItem[];
        courses?: Array<{ id: number; title: string; domain: string }>;
      };
      setTerms(json.terms || []);
      setCourses(json.courses || []);
    } finally {
      setLoading(false);
    }
  }, [query, selectedCourse, sortMode]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadLexicon();
    }, 150);
    return () => clearTimeout(t);
  }, [loadLexicon]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Personal Technical Lexicon
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Every layman-to-professional translation extracted from your courses,
            tracked with Half-Life memory decay so you see which phrases are
            fading before you forget them.
          </p>
        </div>

        {/* Search, Course Filter & Half-Life Sort */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="lexicon-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search technical terms, layman phrases, or definitions..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
            />
          </div>
          <select
            id="lexicon-course-filter"
            value={selectedCourse}
            onChange={(e) => setSelectedCourse(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
          >
            <option value="">All Courses ({courses.length})</option>
            {courses.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            id="lexicon-sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as "decay" | "alpha")}
            className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm font-medium"
          >
            <option value="decay">Fading First (Half-Life)</option>
            <option value="alpha">Alphabetical (A–Z)</option>
          </select>
        </div>

        {/* Terms Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-44 rounded-2xl studio-surface animate-pulse" />
            <div className="h-44 rounded-2xl studio-surface animate-pulse" />
          </div>
        ) : terms.length === 0 ? (
          <div className="studio-card rounded-2xl p-8 text-center text-sm text-[var(--text-muted)]">
            No matching terms found. Try clearing your search or creating a new
            course.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {terms.map((item) => {
              const mem = item.memoryStrength;
              const barPct = mem ? mem.recallPct : item.masteryLevel;
              const barColor =
                mem?.status === "overdue"
                  ? "bg-rose-500"
                  : mem?.status === "fading"
                    ? "bg-amber-500"
                    : mem?.status === "new"
                      ? "bg-[var(--accent-sky)]"
                      : "bg-[var(--accent-emerald)]";

              return (
                <article
                  key={item.id}
                  className="studio-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {item.courseDomain}
                        </span>
                        <h2 className="text-base font-extrabold tracking-tight text-[var(--accent-emerald)]">
                          {item.term}
                        </h2>
                        {item.phoneticHint && (
                          <span className="text-[11px] font-mono text-[var(--text-muted)]">
                            /{item.phoneticHint}/
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakText(`${item.term}. ${item.proUsageExample}`)
                        }
                        aria-label={`Pronounce ${item.term}`}
                        className="btn-tactile p-2 rounded-xl studio-surface text-[var(--accent-emerald)] hover:border-[var(--accent-emerald)]"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Layman -> Pro Mapping */}
                    <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        <span>Layman Cue</span>
                        <ArrowRight className="w-3 h-3" />
                        <span className="text-[var(--accent-emerald)]">
                          Pro Meaning
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        &ldquo;{item.laymanEquivalent}&rdquo;
                      </p>
                    </div>

                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {item.technicalDefinition}
                    </p>

                    <p className="text-xs italic text-[var(--text-primary)] border-l-2 border-[var(--accent-emerald)] pl-3 leading-relaxed">
                      &ldquo;{item.proUsageExample}&rdquo;
                    </p>
                  </div>

                  {/* Half-Life Memory Strength Bar */}
                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <Activity className="w-3 h-3" />
                        Recall Strength
                      </span>
                      <div className="flex items-center gap-1.5">
                        {mem && (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${memoryBadgeStyle(
                              mem.status
                            )}`}
                          >
                            {mem.label} · h={mem.halfLifeDays}d
                          </span>
                        )}
                        <span className="font-mono font-semibold">{barPct}%</span>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
