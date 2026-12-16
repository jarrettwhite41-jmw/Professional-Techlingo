"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react";
import { AppShell, type ProfileSummary } from "@/components/AppShell";
import type { PimsleurBeat, PimsleurChapter } from "@/lib/pimsleur-session";
import {
  apiFetch,
  playCueTone,
  speakText,
  stopSpeaking,
} from "@/lib/client-audio";

interface CourseOption {
  id: number;
  title: string;
  domain: string;
}

type BeatStage =
  | "idle"
  | "speaking_prompt"
  | "speak_pause"
  | "speaking_model"
  | "shadow_pause"
  | "loading_next"
  | "completed";

const DURATION_OPTIONS = [
  { minutes: 10, chapters: 2, label: "10 min", desc: "2 chapters · Quick commute drill" },
  { minutes: 20, chapters: 4, label: "20 min", desc: "4 chapters · Full Pimsleur recall arc" },
  { minutes: 30, chapters: 6, label: "30 min", desc: "6 chapters · Deep multi-unit immersion" },
];

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function PimsleurStudioPage() {
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);

  // Setup state
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [followAlong, setFollowAlong] = useState(true);
  const [chimesEnabled, setChimesEnabled] = useState(true);
  const [speed, setSpeed] = useState(1.0);

  // Episode runtime state
  const [phase, setPhase] = useState<"setup" | "player" | "complete">("setup");
  const [chapters, setChapters] = useState<Record<number, PimsleurChapter>>({});
  const [loadingChapter, setLoadingChapter] = useState<number | null>(null);
  const [activeChapterNum, setActiveChapterNum] = useState(1);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [beatStage, setBeatStage] = useState<BeatStage>("idle");
  const [countdown, setCountdown] = useState(0);
  const [revealedBeatIds, setRevealedBeatIds] = useState<Set<string>>(new Set());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [xpAwarded, setXpAwarded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalChapters =
    DURATION_OPTIONS.find((d) => d.minutes === durationMinutes)?.chapters ?? 4;

  // Refs for clean async playback control
  const cancelledRef = useRef(false);
  const chaptersRef = useRef<Record<number, PimsleurChapter>>({});
  const prefetchPromisesRef = useRef<
    Record<number, Promise<PimsleurChapter | null> | undefined>
  >({});
  const speedRef = useRef(speed);
  const chimesRef = useRef(chimesEnabled);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    chimesRef.current = chimesEnabled;
  }, [chimesEnabled]);

  useEffect(() => {
    chaptersRef.current = chapters;
  }, [chapters]);

  const loadOverview = useCallback(async () => {
    const res = await apiFetch("/api/overview", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      profile: ProfileSummary;
      courses: CourseOption[];
    };
    setProfile(json.profile);
    setCourses(json.courses);
    setSelectedCourseId((prev) => prev ?? json.courses[0]?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadOverview();
    })();
    return () => {
      active = false;
      cancelledRef.current = true;
      stopSpeaking();
    };
  }, [loadOverview]);

  // Elapsed session clock while playing
  const isPlaying =
    beatStage === "speaking_prompt" ||
    beatStage === "speak_pause" ||
    beatStage === "speaking_model" ||
    beatStage === "shadow_pause" ||
    beatStage === "loading_next";

  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isPlaying]);

  const fetchChapter = useCallback(
    async (
      chapterNum: number,
      totalCh: number,
      courseId: number | null,
      prevTerms: string[]
    ): Promise<PimsleurChapter | null> => {
      if (chaptersRef.current[chapterNum]) {
        return chaptersRef.current[chapterNum];
      }
      const existing = prefetchPromisesRef.current[chapterNum];
      if (existing) {
        return existing;
      }

      const promise = (async () => {
        try {
          const res = await apiFetch("/api/pimsleur/chapter", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              courseId,
              chapterNumber: chapterNum,
              totalChapters: totalCh,
              previouslyCoveredTerms: prevTerms,
            }),
          });
          const json = (await res.json()) as {
            chapter?: PimsleurChapter;
            error?: string;
          };
          if (!res.ok || !json.chapter) {
            throw new Error(json.error || `Failed to load chapter ${chapterNum}`);
          }
          chaptersRef.current = {
            ...chaptersRef.current,
            [chapterNum]: json.chapter,
          };
          setChapters((prev) => ({ ...prev, [chapterNum]: json.chapter! }));
          return json.chapter;
        } finally {
          delete prefetchPromisesRef.current[chapterNum];
        }
      })();

      prefetchPromisesRef.current[chapterNum] = promise;
      return promise;
    },
    []
  );

  const sleepCountdown = useCallback(async (seconds: number) => {
    for (let s = seconds; s > 0; s--) {
      if (cancelledRef.current) return;
      setCountdown(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCountdown(0);
  }, []);

  const stopPlayback = useCallback(() => {
    cancelledRef.current = true;
    stopSpeaking();
    setBeatStage("idle");
    setCountdown(0);
  }, []);

  const finishEpisode = useCallback(
    async (completedChapters: number) => {
      stopPlayback();
      setPhase("complete");
      const res = await apiFetch("/api/dialogue/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: selectedCourseId,
          mode: `pimsleur_${durationMinutes}m`,
          turnsCount: Math.max(2, completedChapters * 2),
          accuracyScore: 90,
          terminologyScore: 90,
          fluencyScore: 92,
        }),
      });
      const json = (await res.json()) as {
        xpEarned?: number;
        profile?: ProfileSummary;
      };
      if (json.xpEarned !== undefined) setXpAwarded(json.xpEarned);
      if (json.profile) setProfile(json.profile);
    },
    [durationMinutes, selectedCourseId, stopPlayback]
  );

  const playFromPosition = useCallback(
    async (startChapter: number, startBeat: number) => {
      cancelledRef.current = false;
      setError(null);

      for (let chNum = startChapter; chNum <= totalChapters; chNum++) {
        if (cancelledRef.current) return;

        let chapter: PimsleurChapter | null = chaptersRef.current[chNum] ?? null;
        if (!chapter) {
          setBeatStage("loading_next");
          setLoadingChapter(chNum);
          try {
            const coveredTerms = Object.values(chaptersRef.current).flatMap(
              (c) => c.focusTerms
            );
            chapter = await fetchChapter(
              chNum,
              totalChapters,
              selectedCourseId,
              coveredTerms
            );
          } catch (err) {
            setError(
              err instanceof Error ? err.message : "Failed to load next chapter"
            );
            setBeatStage("idle");
            setLoadingChapter(null);
            return;
          } finally {
            setLoadingChapter(null);
          }
        }
        if (!chapter || cancelledRef.current) return;

        setActiveChapterNum(chNum);
        if (chNum > startChapter && chimesRef.current) {
          playCueTone("chapter");
        }

        // Background prefetch of next chapter so transitions are seamless!
        if (chNum + 1 <= totalChapters && !chaptersRef.current[chNum + 1]) {
          const coveredSoFar = Object.values(chaptersRef.current).flatMap(
            (c) => c.focusTerms
          );
          void fetchChapter(
            chNum + 1,
            totalChapters,
            selectedCourseId,
            coveredSoFar
          ).catch(() => {});
        }

        const firstBeatIdx = chNum === startChapter ? startBeat : 0;
        for (let bIdx = firstBeatIdx; bIdx < chapter.beats.length; bIdx++) {
          if (cancelledRef.current) return;
          const beat: PimsleurBeat = chapter.beats[bIdx];
          setActiveBeatIdx(bIdx);

          // 1. Speak prompt / dialogue line
          setBeatStage("speaking_prompt");
          const pitch =
            beat.speakerLabel === "Stakeholder"
              ? 0.92
              : beat.speakerLabel === "Expert"
                ? 1.06
                : 1.0;
          await speakText(beat.spokenPrompt, {
            speed: speedRef.current,
            pitch,
          });
          if (cancelledRef.current) return;

          // 2. If active recall / repeat beat, play chime + pause for learner speech
          if (beat.pauseSeconds > 0) {
            if (chimesRef.current) playCueTone("speak");
            setBeatStage("speak_pause");
            await sleepCountdown(beat.pauseSeconds);
            if (cancelledRef.current) return;
          }

          // 3. Reveal and speak model executive answer
          if (beat.modelAnswer && beat.modelAnswer.trim()) {
            setRevealedBeatIds((prev) => new Set(prev).add(beat.id));
            if (chimesRef.current) playCueTone("compare");
            setBeatStage("speaking_model");
            await speakText(beat.modelAnswer, {
              speed: speedRef.current,
              pitch: 1.04,
            });
            if (cancelledRef.current) return;

            // 4. Shadow & repeat window
            const shadowSec = beat.shadowSeconds ?? 4;
            if (shadowSec > 0) {
              setBeatStage("shadow_pause");
              await sleepCountdown(shadowSec);
              if (cancelledRef.current) return;
            }
          }
        }
      }

      if (!cancelledRef.current) {
        setBeatStage("completed");
        await finishEpisode(totalChapters);
      }
    },
    [
      fetchChapter,
      finishEpisode,
      selectedCourseId,
      sleepCountdown,
      totalChapters,
    ]
  );

  const handleBuildAndStart = async () => {
    setError(null);
    stopPlayback();
    chaptersRef.current = {};
    prefetchPromisesRef.current = {};
    setChapters({});
    setRevealedBeatIds(new Set());
    setElapsedSeconds(0);
    setActiveChapterNum(1);
    setActiveBeatIdx(0);
    setXpAwarded(null);
    setLoadingChapter(1);

    try {
      const ch1 = await fetchChapter(1, totalChapters, selectedCourseId, []);
      if (!ch1) throw new Error("Could not generate Chapter 1");
      setPhase("player");
      // Kick off Chapter 2 prefetch immediately while Chapter 1 starts playing
      if (totalChapters >= 2) {
        void fetchChapter(
          2,
          totalChapters,
          selectedCourseId,
          ch1.focusTerms
        ).catch(() => {});
      }
      void playFromPosition(1, 0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not build Pimsleur audio session"
      );
    } finally {
      setLoadingChapter(null);
    }
  };

  const activeChapter = chapters[activeChapterNum] ?? null;
  const activeBeat = activeChapter?.beats[activeBeatIdx] ?? null;

  const jumpToBeat = (chNum: number, beatIdx: number) => {
    stopPlayback();
    setActiveChapterNum(chNum);
    setActiveBeatIdx(beatIdx);
    void playFromPosition(chNum, beatIdx);
  };

  const stageBanner = (() => {
    switch (beatStage) {
      case "speaking_prompt":
        return {
          label: `${activeBeat?.speakerLabel || "Narrator"} Speaking...`,
          cls: "text-[var(--accent-sky)]",
        };
      case "speak_pause":
        return {
          label: `Your Turn — Speak Professionally Aloud (${countdown}s)`,
          cls: "text-amber-500",
        };
      case "speaking_model":
        return {
          label: "Model Executive Phrasing — Listen Closely",
          cls: "text-[var(--accent-emerald)]",
        };
      case "shadow_pause":
        return {
          label: `Shadow & Repeat Aloud (${countdown}s)`,
          cls: "text-[var(--accent-emerald)]",
        };
      case "loading_next":
        return {
          label: `Generating Chapter ${loadingChapter || activeChapterNum + 1} with Spiral Recall...`,
          cls: "text-[var(--text-muted)]",
        };
      case "completed":
        return { label: "Episode Complete!", cls: "text-emerald-500" };
      default:
        return { label: "Paused — Press Play to Resume", cls: "text-[var(--text-muted)]" };
    }
  })();

  return (
    <AppShell profile={profile}>
      <div className="space-y-6 max-w-4xl">
        {/* SETUP VIEW */}
        {phase === "setup" && (
          <>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Pimsleur Audio Session Studio
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Full 10, 20, or 30-minute listen, repeat, and follow-along
                episodes with graduated spiral recall — built directly from your
                courses.
              </p>
            </div>

            <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-6">
              {/* Course Picker */}
              <div>
                <label
                  htmlFor="pimsleur-course-select"
                  className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5"
                >
                  1. Choose Course Material
                </label>
                <select
                  id="pimsleur-course-select"
                  value={selectedCourseId ?? ""}
                  onChange={(e) => setSelectedCourseId(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-medium"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.domain})
                    </option>
                  ))}
                </select>
              </div>

              {/* Duration Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  2. Session Length
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = durationMinutes === opt.minutes;
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        id={`pimsleur-duration-${opt.minutes}`}
                        onClick={() => setDurationMinutes(opt.minutes)}
                        className={`text-left p-4 rounded-xl border transition-all ${
                          active
                            ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-extrabold font-mono">
                            {opt.label}
                          </span>
                          <Clock className="w-4 h-4 text-[var(--accent-emerald)]" />
                        </div>
                        <span className="block text-xs text-[var(--text-muted)] mt-1">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audio & Follow-Along Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setFollowAlong((v) => !v)}
                  className="p-3.5 rounded-xl studio-surface text-left space-y-1"
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {followAlong ? (
                      <Eye className="w-4 h-4 text-[var(--accent-emerald)]" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-amber-500" />
                    )}
                    {followAlong ? "Follow-Along Script On" : "Eyes-Free Recall Mode"}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {followAlong
                      ? "Read synchronized cues & model phrasing as you speak."
                      : "Hides model answers until after your speaking pause."}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setChimesEnabled((v) => !v)}
                  className="p-3.5 rounded-xl studio-surface text-left space-y-1"
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {chimesEnabled ? (
                      <Bell className="w-4 h-4 text-[var(--accent-sky)]" />
                    ) : (
                      <BellOff className="w-4 h-4 text-[var(--text-muted)]" />
                    )}
                    {chimesEnabled ? "Speaking Chimes On" : "Chimes Muted"}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Subtle rising chime signals when to speak aloud hands-free.
                  </p>
                </button>

                <div className="p-3.5 rounded-xl studio-surface space-y-2">
                  <span className="block text-xs font-bold">Narration Pace</span>
                  <div className="flex items-center gap-1.5">
                    {[0.85, 1.0, 1.15].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setSpeed(spd)}
                        className={`flex-1 py-1 rounded-lg font-mono text-xs font-bold border ${
                          speed === spd
                            ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {error && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500">
                {error}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                id="start-pimsleur-episode-btn"
                disabled={loadingChapter !== null}
                onClick={handleBuildAndStart}
                className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-50"
              >
                {loadingChapter !== null ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Preparing Chapter 1 (~5 min)...
                  </>
                ) : (
                  <>
                    <Headphones className="w-4 h-4" />
                    Start {durationMinutes}-Minute Pimsleur Episode
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* ACTIVE AUDIO PLAYER + FOLLOW-ALONG SCRIPT */}
        {phase === "player" && activeChapter && (
          <>
            <div className="studio-card rounded-2xl p-5 sm:p-7 space-y-6">
              {/* Top Episode Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-sky)]">
                    <Headphones className="w-3.5 h-3.5" />
                    {durationMinutes}-Min Pimsleur Episode · Chapter{" "}
                    {activeChapterNum} of {totalChapters}
                  </span>
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                    {activeChapter.title}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg studio-surface font-mono text-xs font-bold">
                    {formatClock(elapsedSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFollowAlong((v) => !v)}
                    className="px-2.5 py-1 rounded-lg studio-surface text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {followAlong ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                        Follow-Along
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                        Recall Mode
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => finishEpisode(activeChapterNum)}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
                  >
                    Finish &amp; Save
                  </button>
                </div>
              </div>

              {/* Chapter Progress Pills */}
              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalChapters }, (_, i) => i + 1).map(
                  (num) => {
                    const loaded = Boolean(chapters[num]);
                    const isCurrent = num === activeChapterNum;
                    const isDone = num < activeChapterNum;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => jumpToBeat(num, 0)}
                        className={`flex-1 py-1.5 px-2 rounded-lg font-mono text-[11px] font-bold border transition-all ${
                          isCurrent
                            ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                            : isDone
                              ? "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border-teal-500/30"
                              : loaded
                                ? "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-hairline)]"
                                : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-hairline)] opacity-60"
                        }`}
                      >
                        Ch {num} {loaded && !isCurrent ? "✓" : ""}
                      </button>
                    );
                  }
                )}
              </div>

              {/* Center Audio Stage */}
              <div className="py-6 px-5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center space-y-4">
                <div className="flex items-center justify-center gap-1.5 h-10">
                  {isPlaying ? (
                    <>
                      <span className="w-1.5 h-6 rounded-full bg-[var(--accent-emerald)] animate-wave-1" />
                      <span className="w-1.5 h-9 rounded-full bg-[var(--accent-sky)] animate-wave-2" />
                      <span className="w-1.5 h-7 rounded-full bg-[var(--accent-emerald)] animate-wave-3" />
                      <span className="w-1.5 h-10 rounded-full bg-amber-500 animate-wave-4" />
                      <span className="w-1.5 h-6 rounded-full bg-[var(--accent-sky)] animate-wave-5" />
                    </>
                  ) : (
                    <Headphones className="w-9 h-9 text-[var(--text-muted)]" />
                  )}
                </div>

                <p className={`text-sm font-bold ${stageBanner.cls}`}>
                  {stageBanner.label}
                </p>

                {activeBeat && (
                  <div className="max-w-2xl mx-auto space-y-3">
                    <div className="flex items-center justify-center gap-2 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-semibold">
                        Beat {activeBeatIdx + 1}/{activeChapter.beats.length}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--accent-sky-soft)] text-[var(--accent-sky)] font-semibold">
                        {activeBeat.speakerLabel}
                      </span>
                    </div>

                    <p className="text-base sm:text-lg font-bold leading-snug">
                      {activeBeat.spokenPrompt}
                    </p>

                    {activeBeat.laymanCue && (
                      <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Layman cue: {activeBeat.laymanCue}
                      </p>
                    )}

                    {activeBeat.modelAnswer &&
                      (followAlong ||
                        revealedBeatIds.has(activeBeat.id) ||
                        beatStage === "speaking_model" ||
                        beatStage === "shadow_pause") && (
                        <div className="p-4 rounded-xl bg-teal-500/[0.08] border border-teal-500/25 text-left space-y-1.5 mt-3">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                            Model Professional Phrasing
                          </span>
                          <p className="text-sm sm:text-[15px] font-semibold leading-relaxed">
                            &ldquo;{activeBeat.modelAnswer}&rdquo;
                          </p>
                          {activeBeat.coachingNote && (
                            <p className="text-xs text-[var(--text-secondary)]">
                              {activeBeat.coachingNote}
                            </p>
                          )}
                        </div>
                      )}
                  </div>
                )}
              </div>

              {/* Transport Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    jumpToBeat(activeChapterNum, Math.max(0, activeBeatIdx - 1))
                  }
                  disabled={activeBeatIdx === 0}
                  aria-label="Previous beat"
                  className="btn-tactile p-3 rounded-xl studio-surface disabled:opacity-40"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  id="pimsleur-transport-toggle"
                  onClick={() =>
                    isPlaying
                      ? stopPlayback()
                      : playFromPosition(activeChapterNum, activeBeatIdx)
                  }
                  className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" /> Resume Audio
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => jumpToBeat(activeChapterNum, activeBeatIdx)}
                  aria-label="Repeat current beat"
                  className="btn-tactile p-3 rounded-xl studio-surface"
                  title="Repeat current beat"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (activeBeatIdx + 1 < activeChapter.beats.length) {
                      jumpToBeat(activeChapterNum, activeBeatIdx + 1);
                    } else if (activeChapterNum < totalChapters) {
                      jumpToBeat(activeChapterNum + 1, 0);
                    }
                  }}
                  aria-label="Next beat"
                  className="btn-tactile p-3 rounded-xl studio-surface"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1 ml-2">
                  {[0.85, 1.0, 1.15].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSpeed(spd)}
                      className={`px-2 py-1.5 rounded-lg font-mono text-xs font-bold border ${
                        speed === spd
                          ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)] text-[var(--accent-emerald)]"
                          : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-muted)]"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Follow-Along Synchronized Transcript */}
            <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Follow-Along Script · Chapter {activeChapterNum}
                </h2>
                <span className="text-xs text-[var(--text-muted)]">
                  Tap any line to jump &amp; replay
                </span>
              </div>

              <div className="space-y-2">
                {activeChapter.beats.map((beat, idx) => {
                  const current = idx === activeBeatIdx;
                  const done = idx < activeBeatIdx;
                  const showModel =
                    followAlong || revealedBeatIds.has(beat.id) || done;

                  return (
                    <button
                      key={beat.id}
                      type="button"
                      onClick={() => jumpToBeat(activeChapterNum, idx)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all space-y-1.5 ${
                        current
                          ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                          : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="font-bold text-[var(--accent-emerald)]">
                          {idx + 1}. {beat.speakerLabel} ·{" "}
                          {beat.kind.replace("_", " ")}
                        </span>
                        {beat.pauseSeconds > 0 && (
                          <span className="text-[var(--text-muted)]">
                            {beat.pauseSeconds}s speak pause
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]">
                        {beat.spokenPrompt}
                      </p>
                      {beat.modelAnswer && showModel && (
                        <p className="text-xs font-semibold text-[var(--accent-emerald)] flex items-start gap-1.5 pt-1">
                          <Volume2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>&ldquo;{beat.modelAnswer}&rdquo;</span>
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* COMPLETION SCREEN */}
        {phase === "complete" && (
          <div className="studio-card rounded-2xl p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center mx-auto">
              <Award className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              Pimsleur Audio Session Complete!
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Active listening &amp; spoken time:{" "}
              <strong className="font-mono">{formatClock(elapsedSeconds)}</strong>
              {xpAwarded !== null && (
                <>
                  {" "}
                  ·{" "}
                  <strong className="font-mono text-[var(--accent-emerald)]">
                    +{xpAwarded} XP earned
                  </strong>
                </>
              )}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPhase("setup")}
                className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
              >
                <CheckCircle2 className="w-4 h-4" /> Start Another Episode
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
