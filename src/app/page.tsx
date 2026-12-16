"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Headphones,
  Lock,
  MessageSquare,
  Plus,
  Repeat,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { AppShell, type ProfileSummary } from "@/components/AppShell";
import { apiFetch } from "@/lib/client-audio";

interface UnitOverview {
  id: number;
  orderIndex: number;
  title: string;
  summary: string;
  laymanHook: string;
  technicalGoal: string;
  isUnlocked: boolean;
  stage1Completed: boolean;
  stage2Completed: boolean;
  stage3Completed: boolean;
  checkpointPassed: boolean;
  masteryScore: number;
  buildingTerms?: string[];
}

interface CourseOverview {
  id: number;
  title: string;
  description: string;
  domain: string;
  targetPersona: string;
  targetAudience: string;
  isSample: boolean;
  unitCount: number;
  completedUnits: number;
  sourceCount: number;
  termCount: number;
  avgMastery: number;
  units: UnitOverview[];
}

interface OverviewPayload {
  profile: ProfileSummary;
  courses: CourseOverview[];
  stats: {
    totalCourses: number;
    totalTerms: number;
    dueReviews: number;
    masteredTerms: number;
  };
  environment: {
    hasOpenAiKey: boolean;
    hasServerOpenAiKey: boolean;
    isRemotePostgres: boolean;
    passcodeEnabled: boolean;
  };
}

function MasteryRing({
  percent,
  label,
  locked,
}: {
  percent: number;
  label: string;
  locked?: boolean;
}) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, percent) / 100) * circumference;

  return (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
      <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="var(--bg-subtle)"
          strokeWidth="4.5"
        />
        {!locked && (
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={percent >= 100 ? "#10b981" : "#0d9488"}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700"
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-bold">
        {locked ? (
          <Lock className="w-4 h-4 text-[var(--text-muted)]" />
        ) : (
          label
        )}
      </span>
    </div>
  );
}

function UnitCard({
  courseId,
  unit,
  isLast,
}: {
  courseId: number;
  unit: UnitOverview;
  isLast: boolean;
}) {
  const locked = !unit.isUnlocked;

  return (
    <div className="relative">
      {!isLast && (
        <div
          className="hidden sm:block absolute left-9 top-16 bottom-[-24px] w-0.5 bg-[var(--border-hairline)]"
          aria-hidden="true"
        />
      )}

      <article
        className={`studio-card rounded-2xl p-5 sm:p-6 transition-all ${
          locked ? "opacity-65" : ""
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <MasteryRing
            percent={unit.masteryScore}
            label={`D${unit.orderIndex}`}
            locked={locked}
          />

          <div className="flex-1 min-w-0 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span>Day {unit.orderIndex}</span>
                  {unit.orderIndex > 1 && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/12 text-amber-600 dark:text-amber-400 normal-case font-sans">
                      Builds on Day 1
                      {unit.orderIndex > 2 ? `–${unit.orderIndex - 1}` : ""}
                    </span>
                  )}
                  {unit.checkpointPassed && (
                    <span className="text-[var(--accent-emerald)]">
                      · Mastered
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-bold tracking-tight mt-0.5">
                  {unit.title}
                </h3>
              </div>
              {unit.checkpointPassed && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]">
                  <Award className="w-3.5 h-3.5" /> Checkpoint Passed
                </span>
              )}
            </div>

            {unit.buildingTerms && unit.buildingTerms.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
                  New Phrases:
                </span>
                {unit.buildingTerms.map((term) => (
                  <span
                    key={term}
                    className="px-2.5 py-0.5 rounded-md bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-mono text-[11px] font-semibold"
                  >
                    {term}
                  </span>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px] mb-1">
                  Layman Starting Point
                </span>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {unit.laymanHook}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                <span className="block font-semibold text-[var(--accent-emerald)] uppercase tracking-wider text-[10px] mb-1">
                  Professional Outcome
                </span>
                <p className="text-[var(--text-primary)] leading-relaxed">
                  {unit.technicalGoal}
                </p>
              </div>
            </div>

            {locked ? (
              <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Pass Day {unit.orderIndex - 1}&apos;s Checkpoint (or complete
                Stage 3) to unlock this Day.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <StageActionPill
                  href={`/courses/${courseId}/units/${unit.id}?mode=stage1`}
                  id={`unit-${unit.id}-stage1`}
                  label="1. Layman"
                  sub="Intuition"
                  done={unit.stage1Completed}
                  icon={BookOpen}
                />
                <StageActionPill
                  href={`/courses/${courseId}/units/${unit.id}?mode=stage2`}
                  id={`unit-${unit.id}-stage2`}
                  label="2. Precision"
                  sub="Terms & Mic"
                  done={unit.stage2Completed}
                  icon={Zap}
                />
                <StageActionPill
                  href={`/courses/${courseId}/units/${unit.id}?mode=stage3`}
                  id={`unit-${unit.id}-stage3`}
                  label="3. Dialogue"
                  sub="AI Roleplay"
                  done={unit.stage3Completed}
                  icon={MessageSquare}
                />
                <StageActionPill
                  href={`/courses/${courseId}/units/${unit.id}?mode=pimsleur`}
                  id={`unit-${unit.id}-pimsleur`}
                  label="Pimsleur"
                  sub="Hands-Free"
                  done={false}
                  icon={Headphones}
                  accent="sky"
                />
                <StageActionPill
                  href={`/courses/${courseId}/units/${unit.id}?mode=checkpoint`}
                  id={`unit-${unit.id}-checkpoint`}
                  label="Checkpoint"
                  sub="Unlock Next"
                  done={unit.checkpointPassed}
                  icon={ShieldCheck}
                  accent="amber"
                />
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

export default function HomePage() {
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [weekOverrides, setWeekOverrides] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch("/api/overview", { cache: "no-store" });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error ||
            `Failed to load studio overview (HTTP ${res.status})`
        );
      }
      const json = (await res.json()) as OverviewPayload;
      setData(json);
      setSelectedCourseId((prev) => {
        if (prev && json.courses.some((c) => c.id === prev)) return prev;
        return json.courses[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load courses");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadOverview();
    })();
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const activeCourse =
    data?.courses.find((c) => c.id === selectedCourseId) ||
    data?.courses[0] ||
    null;

  const handleDeleteCourse = async (courseId: number, title: string) => {
    if (!window.confirm(`Delete "${title}" and its units/lexicon?`)) return;
    await apiFetch(`/api/courses/${courseId}`, { method: "DELETE" });
    await loadOverview();
  };

  // Group large courses (>6 Days) into 5-Day Weeks for effortless navigation
  const useWeekGroups = Boolean(activeCourse && activeCourse.units.length > 6);
  const weekGroups = (() => {
    if (!activeCourse || !useWeekGroups) return [];
    const groups: Array<{
      weekNum: number;
      startDay: number;
      endDay: number;
      units: UnitOverview[];
      completedCount: number;
      hasUnlocked: boolean;
      isCurrentWeek: boolean;
    }> = [];

    // Find the learner's active frontier Day (last unlocked unit not yet passed, or last unlocked)
    let activeUnitOrder = 1;
    for (const u of activeCourse.units) {
      if (u.isUnlocked) {
        activeUnitOrder = u.orderIndex;
        if (!u.checkpointPassed) break;
      }
    }

    const perWeek = 5;
    for (let i = 0; i < activeCourse.units.length; i += perWeek) {
      const slice = activeCourse.units.slice(i, i + perWeek);
      const startDay = slice[0].orderIndex;
      const endDay = slice[slice.length - 1].orderIndex;
      groups.push({
        weekNum: Math.floor(i / perWeek) + 1,
        startDay,
        endDay,
        units: slice,
        completedCount: slice.filter((u) => u.checkpointPassed).length,
        hasUnlocked: slice.some((u) => u.isUnlocked),
        isCurrentWeek: activeUnitOrder >= startDay && activeUnitOrder <= endDay,
      });
    }
    return groups;
  })();

  const isWeekExpanded = (courseId: number, weekNum: number, defaultOpen: boolean) => {
    const key = `${courseId}-${weekNum}`;
    if (key in weekOverrides) return weekOverrides[key];
    return defaultOpen;
  };

  const toggleWeek = (courseId: number, weekNum: number, currentOpen: boolean) => {
    const key = `${courseId}-${weekNum}`;
    setWeekOverrides((prev) => ({ ...prev, [key]: !currentOpen }));
  };

  const setAllWeeks = (courseId: number, open: boolean) => {
    setWeekOverrides((prev) => {
      const next = { ...prev };
      for (const wg of weekGroups) {
        next[`${courseId}-${wg.weekNum}`] = open;
      }
      return next;
    });
  };

  return (
    <AppShell profile={data?.profile} dueReviews={data?.stats.dueReviews}>
      <div className="space-y-8">
        {/* Top Action Row */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Fluency Curriculum Path
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Turn raw docs, multi-URL tracks, and talks into spoken technical mastery.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dialogue"
              id="home-dialogue-cta"
              className="btn-tactile inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold studio-card hover:border-[var(--border-strong)]"
            >
              <MessageSquare className="w-4 h-4 text-[var(--accent-emerald)]" />
              Dialogue Lab
            </Link>
            <Link
              href="/pimsleur"
              id="home-pimsleur-cta"
              className="btn-tactile inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold studio-card hover:border-[var(--border-strong)]"
            >
              <Headphones className="w-4 h-4 text-[var(--accent-sky)]" />
              10–30m Audio
            </Link>
            <Link
              href="/review"
              id="home-review-cta"
              className="btn-tactile inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold studio-card hover:border-[var(--border-strong)]"
            >
              <Repeat className="w-4 h-4 text-amber-500" />
              SRS Review
              {(data?.stats.dueReviews ?? 0) > 0 && (
                <span className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  {data?.stats.dueReviews}
                </span>
              )}
            </Link>
            <Link
              href="/courses/new"
              id="home-new-course-cta"
              className="btn-tactile inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-[var(--accent-emerald)] text-white hover:opacity-95"
            >
              <Plus className="w-4 h-4" />
              New Course
            </Link>
          </div>
        </section>

        {/* Optional Setup Hint Banner */}
        {data && !data.environment.hasOpenAiKey && (
          <div className="studio-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Running with built-in starter curriculum &amp; browser Web Speech audio. Add a{" "}
                <strong className="text-[var(--text-primary)]">Gemini</strong> or{" "}
                <strong className="text-[var(--text-primary)]">OpenAI API key</strong> in
                Settings (or Vercel env vars) for custom AI-authored courses and coaching.
              </span>
            </div>
            <Link
              href="/settings"
              className="font-semibold text-[var(--accent-emerald)] hover:underline shrink-0"
            >
              Configure Key →
            </Link>
          </div>
        )}

        {/* Course Switcher Pills */}
        {data && data.courses.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {data.courses.map((course) => {
              const selected = activeCourse?.id === course.id;
              return (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => setSelectedCourseId(course.id)}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-left border transition-all ${
                    selected
                      ? "bg-[var(--bg-surface)] border-[var(--accent-emerald)] shadow-sm"
                      : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold truncate max-w-[220px]">
                      {course.title}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--accent-emerald)]">
                      {course.avgMastery}%
                    </span>
                  </div>
                  <span className="block text-[11px] text-[var(--text-muted)] mt-0.5">
                    {course.domain} · {course.unitCount} days
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {loading && (
          <div className="space-y-4">
            <div className="h-36 rounded-2xl studio-surface animate-pulse" />
            <div className="h-44 rounded-2xl studio-surface animate-pulse" />
          </div>
        )}

        {error && (
          <div className="studio-card rounded-2xl p-6 text-sm text-rose-500">
            {error}
          </div>
        )}

        {/* Active Course Overview & Unit Path */}
        {!loading && activeCourse && (
          <div className="space-y-6">
            {/* Course Banner */}
            <div className="studio-card rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                    <span className="px-2.5 py-0.5 rounded-md bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-semibold">
                      {activeCourse.domain}
                    </span>
                    {activeCourse.isSample && (
                      <span className="px-2.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-hairline)]">
                        Pre-loaded Starter Track
                      </span>
                    )}
                    <span className="text-[var(--text-muted)]">
                      {activeCourse.unitCount} Day{activeCourse.unitCount === 1 ? "" : "s"} ·{" "}
                      {activeCourse.sourceCount} source
                      {activeCourse.sourceCount === 1 ? "" : "s"} ·{" "}
                      {activeCourse.termCount} lexicon phrases
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                    {activeCourse.title}
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {activeCourse.description}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                    <span>
                      <strong className="text-[var(--text-primary)]">Persona:</strong>{" "}
                      {activeCourse.targetPersona}
                    </span>
                    <span>
                      <strong className="text-[var(--text-primary)]">Audience:</strong>{" "}
                      {activeCourse.targetAudience}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-start">
                  <Link
                    href={`/courses/new?expand=${activeCourse.id}`}
                    id="expand-course-btn"
                    className="btn-tactile inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border border-teal-500/30 hover:opacity-90"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Add URLs / Expand
                  </Link>
                  <MasteryRing
                    percent={activeCourse.avgMastery}
                    label={`${activeCourse.avgMastery}%`}
                  />
                  {!activeCourse.isSample && (
                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteCourse(activeCourse.id, activeCourse.title)
                      }
                      aria-label="Delete course"
                      className="p-2 rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Week-Grouped Path for Large Courses (> 6 Days) */}
            {useWeekGroups ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-muted)]">
                    Organized into {weekGroups.length} weekly modules ({activeCourse.units.length} Days total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAllWeeks(activeCourse.id, true)}
                      className="text-xs font-semibold text-[var(--accent-emerald)] hover:underline"
                    >
                      Expand All
                    </button>
                    <span className="text-[var(--text-muted)]">·</span>
                    <button
                      type="button"
                      onClick={() => setAllWeeks(activeCourse.id, false)}
                      className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>

                {weekGroups.map((wg) => {
                  const open = isWeekExpanded(
                    activeCourse.id,
                    wg.weekNum,
                    wg.isCurrentWeek
                  );
                  return (
                    <div key={wg.weekNum} className="space-y-4">
                      <button
                        type="button"
                        onClick={() => toggleWeek(activeCourse.id, wg.weekNum, open)}
                        className={`w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border text-left transition-all ${
                          wg.isCurrentWeek
                            ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                            : "studio-card hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          {open ? (
                            <ChevronDown className="w-4 h-4 text-[var(--accent-emerald)]" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                          )}
                          <div>
                            <span className="text-sm font-extrabold tracking-tight">
                              Week {wg.weekNum} · Days {wg.startDay}–{wg.endDay}
                            </span>
                            {wg.isCurrentWeek && (
                              <span className="ml-2 px-2 py-0.5 rounded bg-[var(--accent-emerald)] text-white text-[10px] font-bold uppercase tracking-wider">
                                Current
                              </span>
                            )}
                            <span className="block text-[11px] text-[var(--text-muted)] mt-0.5">
                              {wg.units.map((u) => u.title).join(" · ")}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-[var(--text-secondary)] shrink-0">
                          {wg.completedCount}/{wg.units.length} mastered
                        </span>
                      </button>

                      {open && (
                        <div className="space-y-5 pl-0 sm:pl-2">
                          {wg.units.map((unit, idx) => (
                            <UnitCard
                              key={unit.id}
                              courseId={activeCourse.id}
                              unit={unit}
                              isLast={idx === wg.units.length - 1}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Direct Duolingo-Style Vertical Mastery Path (<= 6 Days) */
              <div className="relative space-y-5">
                {activeCourse.units.map((unit, idx) => (
                  <UnitCard
                    key={unit.id}
                    courseId={activeCourse.id}
                    unit={unit}
                    isLast={idx === activeCourse.units.length - 1}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function StageActionPill({
  href,
  id,
  label,
  sub,
  done,
  icon: Icon,
  accent = "emerald",
}: {
  href: string;
  id: string;
  label: string;
  sub: string;
  done: boolean;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "emerald" | "sky" | "amber";
}) {
  const iconTone =
    done
      ? "text-[var(--accent-emerald)]"
      : accent === "sky"
        ? "text-[var(--accent-sky)]"
        : accent === "amber"
          ? "text-[var(--accent-amber)]"
          : "text-[var(--text-secondary)]";

  return (
    <Link
      href={href}
      id={id}
      className={`btn-tactile flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all ${
        done
          ? "bg-[var(--accent-emerald-soft)] border-teal-500/30"
          : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)]"
      }`}
    >
      {done ? (
        <CheckCircle2 className="w-4 h-4 text-[var(--accent-emerald)] shrink-0" />
      ) : (
        <Icon className={`w-4 h-4 shrink-0 ${iconTone}`} />
      )}
      <div className="min-w-0">
        <span className="block text-xs font-bold leading-tight truncate">
          {label}
        </span>
        <span className="block text-[10px] text-[var(--text-muted)] truncate mt-0.5">
          {sub}
        </span>
      </div>
    </Link>
  );
}
