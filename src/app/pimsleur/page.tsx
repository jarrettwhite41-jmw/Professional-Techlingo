"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Bell,
  BellOff,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Layers,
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
  units: Array<{ id: number; orderIndex: number; title: string }>;
}

type BeatStage =
  | "idle"
  | "speaking_partner"
  | "speaking_prompt"
  | "speak_pause"
  | "speaking_model"
  | "shadow_pause"
  | "loading_next"
  | "completed";

const DURATION_OPTIONS = [
  { minutes: 10, chapters: 2, label: "10 min", desc: "2 chapters · Focused conversation arc" },
  { minutes: 20, chapters: 4, label: "20 min", desc: "4 chapters · Classic Pimsleur build & spiral" },
  { minutes: 30, chapters: 6, label: "30 min", desc: "6 chapters · Full daily immersion episode" },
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
  const [dayNumber, setDayNumber] = useState<number>(1);

  // Setup state
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [followAlong, setFollowAlong] = useState(true);
  const [chimesEnabled, setChimesEnabled] = useState(true);
  const [speed, setSpeed] = useState(1.0);

  // Episode runtime state
  const [phase, setPhase] = useState<"setup" | "player" | "complete">("setup");
  const [playerTab, setPlayerTab] = useState<"audio" | "booklet">("audio");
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

  const selectedCourse =
    courses.find((c) => c.id === selectedCourseId) || courses[0] || null;

  const isPlaying =
    beatStage === "speaking_partner" ||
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
      dayNum: number,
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
              dayNumber: dayNum,
              chapterNumber: chapterNum,
              totalChapters: totalCh,
              previouslyCoveredTerms: prevTerms,
            }),
          });
          const text = await res.text();
          let json: { chapter?: PimsleurChapter; error?: string } = {};
          try {
            json = JSON.parse(text) as { chapter?: PimsleurChapter; error?: string };
          } catch {
            throw new Error(`Server returned HTTP ${res.status}`);
          }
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
          mode: `pimsleur_day${dayNumber}_${durationMinutes}m`,
          turnsCount: Math.max(2, completedChapters * 2),
          accuracyScore: 90,
          terminologyScore: 90,
          fluencyScore: 92,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        xpEarned?: number;
        profile?: ProfileSummary;
      };
      if (json.xpEarned !== undefined) setXpAwarded(json.xpEarned);
      if (json.profile) setProfile(json.profile);
    },
    [dayNumber, durationMinutes, selectedCourseId, stopPlayback]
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
            const coveredTerms = Object.values(chaptersRef.current).flatMap((c) =>
              c.buildingWords.map((w) => w.phrase)
            );
            chapter = await fetchChapter(
              chNum,
              totalChapters,
              selectedCourseId,
              dayNumber,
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

        // Background prefetch of next chapter so transitions stay seamless
        if (chNum + 1 <= totalChapters && !chaptersRef.current[chNum + 1]) {
          const coveredSoFar = Object.values(chaptersRef.current).flatMap((c) =>
            c.buildingWords.map((w) => w.phrase)
          );
          void fetchChapter(
            chNum + 1,
            totalChapters,
            selectedCourseId,
            dayNumber,
            coveredSoFar
          ).catch(() => {});
        }

        const firstBeatIdx = chNum === startChapter ? startBeat : 0;
        for (let bIdx = firstBeatIdx; bIdx < chapter.beats.length; bIdx++) {
          if (cancelledRef.current) return;
          const beat: PimsleurBeat = chapter.beats[bIdx];
          setActiveBeatIdx(bIdx);

          // 1. If Maya speaks a live conversational line right before your turn, play Maya first!
          if (beat.partnerLine && beat.partnerLine.trim()) {
            setBeatStage("speaking_partner");
            await speakText(beat.partnerLine, {
              speed: speedRef.current,
              pitch: 1.08,
            });
            if (cancelledRef.current) return;
          }

          // 2. Speak the Coach / Maya / Devon prompt
          setBeatStage("speaking_prompt");
          const pitch =
            beat.speakerLabel === "Maya"
              ? 1.08
              : beat.speakerLabel === "Devon"
                ? 0.92
                : 1.0;
          await speakText(beat.spokenPrompt, {
            speed: speedRef.current,
            pitch,
          });
          if (cancelledRef.current) return;

          // 3. Timed pause for learner to respond aloud
          if (beat.pauseSeconds > 0) {
            if (chimesRef.current) playCueTone("speak");
            setBeatStage("speak_pause");
            await sleepCountdown(beat.pauseSeconds);
            if (cancelledRef.current) return;
          }

          // 4. Devon delivers the natural model phrasing to compare & shadow
          if (beat.modelAnswer && beat.modelAnswer.trim()) {
            setRevealedBeatIds((prev) => new Set(prev).add(beat.id));
            if (chimesRef.current) playCueTone("compare");
            setBeatStage("speaking_model");
            await speakText(beat.modelAnswer, {
              speed: speedRef.current,
              pitch: 0.92,
            });
            if (cancelledRef.current) return;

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
      dayNumber,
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
    setPlayerTab("audio");
    setXpAwarded(null);
    setLoadingChapter(1);

    try {
      const ch1 = await fetchChapter(
        1,
        totalChapters,
        selectedCourseId,
        dayNumber,
        []
      );
      if (!ch1) throw new Error("Could not generate Chapter 1");
      setPhase("player");
      if (totalChapters >= 2) {
        void fetchChapter(
          2,
          totalChapters,
          selectedCourseId,
          dayNumber,
          ch1.buildingWords.map((w) => w.phrase)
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
      case "speaking_partner":
        return {
          label: "Maya Speaking to You — Listen Naturally...",
          cls: "text-amber-500",
        };
      case "speaking_prompt":
        return {
          label: `${activeBeat?.speakerLabel || "Coach"} Speaking...`,
          cls: "text-[var(--accent-sky)]",
        };
      case "speak_pause":
        return {
          label: `Your Turn — Reply Naturally Aloud (${countdown}s)`,
          cls: "text-amber-500",
        };
      case "speaking_model":
        return {
          label: "Devon's Natural Phrasing — Listen & Compare",
          cls: "text-[var(--accent-emerald)]",
        };
      case "shadow_pause":
        return {
          label: `Shadow & Repeat Aloud (${countdown}s)`,
          cls: "text-[var(--accent-emerald)]",
        };
      case "loading_next":
        return {
          label: `Crafting Chapter ${loadingChapter || activeChapterNum + 1} (carrying earlier words forward)...`,
          cls: "text-[var(--text-muted)]",
        };
      case "completed":
        return { label: "Episode Complete!", cls: "text-emerald-500" };
      default:
        return { label: "Paused — Press Play to Resume", cls: "text-[var(--text-muted)]" };
    }
  })();

  const activeWordsSet = new Set(
    (activeBeat?.buildingWords || []).map((w) => w.toLowerCase())
  );

  return (
    <AppShell profile={profile}>
      <div className="space-y-6 max-w-4xl">
        {/* SETUP VIEW */}
        {phase === "setup" && (
          <>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Pimsleur Conversational Audio &amp; Study Booklet
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Acquire technical fluency like a new language: one continuous
                conversation per episode, slowly building 3 core phrases across
                varied sentences while carrying forward earlier days—plus a
                Read-Aloud Study Booklet.
              </p>
            </div>

            <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-6">
              {/* Course & Cumulative Day Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="pimsleur-course-select"
                    className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5"
                  >
                    1. Course Track
                  </label>
                  <select
                    id="pimsleur-course-select"
                    value={selectedCourseId ?? ""}
                    onChange={(e) => {
                      setSelectedCourseId(Number(e.target.value));
                      setDayNumber(1);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-medium"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.domain})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pimsleur-day-select"
                    className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5"
                  >
                    2. Cumulative Day / Lesson
                  </label>
                  <select
                    id="pimsleur-day-select"
                    value={dayNumber}
                    onChange={(e) => setDayNumber(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-medium"
                  >
                    {(selectedCourse?.units || [{ id: 1, orderIndex: 1, title: "Foundations" }]).map(
                      (u) => (
                        <option key={u.id} value={u.orderIndex}>
                          Day {u.orderIndex}: {u.title}
                          {u.orderIndex > 1
                            ? ` (recycles Day 1–${u.orderIndex - 1})`
                            : " (fresh start)"}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {/* Duration Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  3. Session Length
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
                      ? "See the conversation & highlighted building words live."
                      : "Hides Devon's phrasing until after the speaking chime."}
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
                    Subtle chime cues when to reply to Maya hands-free.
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
                    Crafting Day {dayNumber} Conversation...
                  </>
                ) : (
                  <>
                    <Headphones className="w-4 h-4" />
                    Start Day {dayNumber} · {durationMinutes}-Min Episode
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* ACTIVE EPISODE PLAYER + STUDY BOOKLET */}
        {phase === "player" && activeChapter && (
          <>
            {/* Episode Header & Tab Switcher */}
            <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-sky)]">
                    <Headphones className="w-3.5 h-3.5" />
                    Day {activeChapter.dayNumber} · Chapter {activeChapterNum} of{" "}
                    {totalChapters} ({durationMinutes}m Episode)
                  </span>
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                    {activeChapter.title}
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {activeChapter.storylineSetting}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg studio-surface font-mono text-xs font-bold">
                    {formatClock(elapsedSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() => finishEpisode(activeChapterNum)}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
                  >
                    Finish &amp; Save
                  </button>
                </div>
              </div>

              {/* Building-Block Words Spotlight (repeats across sentences!) */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                    Building Words Repeating Through This Conversation
                  </span>
                  {activeChapter.carriedOverWords.length > 0 && (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      + Carrying forward: {activeChapter.carriedOverWords.join(", ")}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {activeChapter.buildingWords.map((bw) => {
                    const lit = activeWordsSet.has(bw.phrase.toLowerCase());
                    return (
                      <button
                        key={bw.phrase}
                        type="button"
                        onClick={() => speakText(bw.phrase, { speed })}
                        className={`text-left p-2.5 rounded-lg border transition-all ${
                          lit
                            ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                            : "bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold font-mono text-[var(--accent-emerald)]">
                            {bw.phrase}
                          </span>
                          <Volume2 className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                        </div>
                        <span className="block text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                          {bw.laymanMeaning}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chapter Pills + Audio vs Study Booklet Switch */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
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

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    id="pimsleur-tab-audio"
                    onClick={() => setPlayerTab("audio")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                      playerTab === "audio"
                        ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                        : "studio-surface text-[var(--text-secondary)]"
                    }`}
                  >
                    <Headphones className="w-3.5 h-3.5" /> Audio Conversation
                  </button>
                  <button
                    type="button"
                    id="pimsleur-tab-booklet"
                    onClick={() => {
                      stopPlayback();
                      setPlayerTab("booklet");
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                      playerTab === "booklet"
                        ? "bg-amber-500 text-white border-amber-500"
                        : "studio-surface text-[var(--text-secondary)]"
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" /> Study Booklet
                  </button>
                </div>
              </div>
            </div>

            {/* TAB 1: AUDIO CONVERSATION PLAYER + FOLLOW-ALONG */}
            {playerTab === "audio" && (
              <>
                <div className="studio-card rounded-2xl p-6 space-y-6">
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
                            Step {activeBeatIdx + 1}/{activeChapter.beats.length}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--accent-sky-soft)] text-[var(--accent-sky)] font-semibold">
                            {activeBeat.speakerLabel}
                          </span>
                        </div>

                        {/* Live Partner Line (Maya speaking right before your reply) */}
                        {activeBeat.partnerLine && (
                          <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-left space-y-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                              Maya says to you:
                            </span>
                            <p className="text-sm font-semibold">
                              &ldquo;{activeBeat.partnerLine}&rdquo;
                            </p>
                          </div>
                        )}

                        <p className="text-base sm:text-lg font-bold leading-snug">
                          {activeBeat.spokenPrompt}
                        </p>

                        {activeBeat.laymanCue && (
                          <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                            Plain-English cue: {activeBeat.laymanCue}
                          </p>
                        )}

                        {activeBeat.modelAnswer &&
                          (followAlong ||
                            revealedBeatIds.has(activeBeat.id) ||
                            beatStage === "speaking_model" ||
                            beatStage === "shadow_pause") && (
                            <div className="p-4 rounded-xl bg-teal-500/[0.08] border border-teal-500/25 text-left space-y-1.5">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                                Natural Reply (Devon) — Shadow Aloud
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

                  {/* Transport Bar */}
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        jumpToBeat(
                          activeChapterNum,
                          Math.max(0, activeBeatIdx - 1)
                        )
                      }
                      disabled={activeBeatIdx === 0}
                      aria-label="Previous step"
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
                      aria-label="Repeat current step"
                      className="btn-tactile p-3 rounded-xl studio-surface"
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
                      aria-label="Next step"
                      className="btn-tactile p-3 rounded-xl studio-surface"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setFollowAlong((v) => !v)}
                      className="px-3 py-2 rounded-xl studio-surface text-xs font-semibold inline-flex items-center gap-1.5"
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
                  </div>
                </div>

                {/* Live Synchronized Script */}
                <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Conversation Flow Script · Chapter {activeChapterNum}
                    </h2>
                    <span className="text-xs text-[var(--text-muted)]">
                      Tap any beat to replay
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
                              {beat.kind.replace(/_/g, " ")}
                            </span>
                            {beat.pauseSeconds > 0 && (
                              <span className="text-[var(--text-muted)]">
                                {beat.pauseSeconds}s reply pause
                              </span>
                            )}
                          </div>
                          {beat.partnerLine && (
                            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                              Maya: &ldquo;{beat.partnerLine}&rdquo;
                            </p>
                          )}
                          <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-primary)]">
                            {beat.spokenPrompt}
                          </p>
                          {beat.modelAnswer && showModel && (
                            <p className="text-xs font-semibold text-[var(--accent-emerald)] flex items-start gap-1.5 pt-1">
                              <Volume2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>Devon: &ldquo;{beat.modelAnswer}&rdquo;</span>
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: PIMSLEUR STUDY BOOKLET / READ-ALOUD COMPANION */}
            {playerTab === "booklet" && (
              <div className="space-y-4">
                <div className="studio-surface rounded-2xl p-4 text-xs text-[var(--text-secondary)] flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>
                    <strong className="text-[var(--text-primary)]">
                      Study Booklet (Read-Aloud Companion):
                    </strong>{" "}
                    Just like Pimsleur&apos;s Reading Booklet, these short passages
                    use ONLY the building phrases unlocked through Day{" "}
                    {activeChapter.dayNumber}. Read each line aloud smoothly, then
                    tap any line to check cadence.
                  </span>
                </div>

                {activeChapter.studyBooklet.map((item) => (
                  <article
                    key={item.id}
                    className="studio-card rounded-2xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          {item.format}
                        </span>
                        <h2 className="text-base sm:text-lg font-bold tracking-tight">
                          {item.title}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            item.lines.map((l) => l.text).join(" "),
                            { speed }
                          )
                        }
                        className="btn-tactile inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--accent-emerald)] text-white"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> Read Passage Aloud
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {item.lines.map((line, lIdx) => (
                        <div
                          key={lIdx}
                          className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1">
                            {line.speaker && (
                              <span className="block text-[11px] font-mono font-bold text-[var(--accent-emerald)]">
                                {line.speaker}
                              </span>
                            )}
                            <p className="text-sm sm:text-[15px] leading-relaxed font-medium">
                              {line.text}
                            </p>
                            {line.highlightedWords.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1">
                                {line.highlightedWords.map((w) => (
                                  <span
                                    key={w}
                                    className="px-2 py-0.5 rounded bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-mono text-[10px] font-semibold"
                                  >
                                    {w}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => speakText(line.text, { speed })}
                            aria-label="Play line"
                            className="p-2 rounded-lg studio-surface text-[var(--accent-emerald)] shrink-0"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)]">
                      <strong>Plain-English Gist:</strong> {item.plainEnglishGist}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {/* COMPLETION SCREEN */}
        {phase === "complete" && (
          <div className="studio-card rounded-2xl p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center mx-auto">
              <Award className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              Day {dayNumber} Pimsleur Episode Complete!
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Active listening &amp; speaking time:{" "}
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
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {selectedCourse && dayNumber < selectedCourse.units.length && (
                <button
                  type="button"
                  onClick={() => {
                    setDayNumber((d) => d + 1);
                    setPhase("setup");
                  }}
                  className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
                >
                  Continue to Day {dayNumber + 1} →
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhase("setup")}
                className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold studio-surface"
              >
                <CheckCircle2 className="w-4 h-4" /> Episode Setup
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
