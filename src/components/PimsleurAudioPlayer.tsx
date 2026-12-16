"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Headphones,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Volume2,
} from "lucide-react";
import type { PimsleurData } from "@/lib/types";
import {
  computeComfortablePauseSeconds,
  type PimsleurPaceMode,
} from "@/lib/pimsleur-session";
import { playCueTone, speakText, stopSpeaking } from "@/lib/client-audio";

type Phase = "idle" | "narrating" | "speak_pause" | "modeling" | "shadow_pause" | "done";

const PACE_MODES: Array<{ mode: PimsleurPaceMode; label: string }> = [
  { mode: "relaxed", label: "Relaxed (+45%)" },
  { mode: "standard", label: "Standard" },
  { mode: "untimed", label: "Untimed" },
  { mode: "brisk", label: "Brisk" },
];

export function PimsleurAudioPlayer({
  data,
  onComplete,
}: {
  data: PimsleurData;
  onComplete: () => void;
}) {
  const [drillIdx, setDrillIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [countdown, setCountdown] = useState(0);
  const [isWaitingUntimed, setIsWaitingUntimed] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [paceMode, setPaceMode] = useState<PimsleurPaceMode>("relaxed");
  const [showModelText, setShowModelText] = useState(false);

  const cancelledRef = useRef(false);
  const skipPauseRef = useRef(false);
  const bonusSecondsRef = useRef(0);
  const untimedResolverRef = useRef<(() => void) | null>(null);
  const paceModeRef = useRef<PimsleurPaceMode>(paceMode);
  const speedRef = useRef(speed);

  useEffect(() => {
    paceModeRef.current = paceMode;
  }, [paceMode]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const drill = data.drills[drillIdx];

  const handleAddFiveSeconds = useCallback(() => {
    if (paceModeRef.current === "untimed") return;
    bonusSecondsRef.current += 5;
    setCountdown((c) => c + 5);
  }, []);

  const handleDoneSpeaking = useCallback(() => {
    skipPauseRef.current = true;
    if (untimedResolverRef.current) {
      const resolve = untimedResolverRef.current;
      untimedResolverRef.current = null;
      resolve();
    }
  }, []);

  const waitPause = useCallback(async (seconds: number) => {
    if (seconds < 0) {
      setIsWaitingUntimed(true);
      setCountdown(0);
      await new Promise<void>((resolve) => {
        untimedResolverRef.current = resolve;
      });
      untimedResolverRef.current = null;
      setIsWaitingUntimed(false);
      return;
    }

    skipPauseRef.current = false;
    bonusSecondsRef.current = 0;
    let remaining = seconds;

    while (remaining > 0) {
      if (cancelledRef.current || skipPauseRef.current) break;
      setCountdown(remaining);
      for (let tick = 0; tick < 5; tick++) {
        if (cancelledRef.current || skipPauseRef.current) break;
        if (bonusSecondsRef.current > 0) {
          remaining += bonusSecondsRef.current;
          bonusSecondsRef.current = 0;
          setCountdown(remaining);
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      if (cancelledRef.current || skipPauseRef.current) break;
      remaining -= 1;
      if (bonusSecondsRef.current > 0) {
        remaining += bonusSecondsRef.current;
        bonusSecondsRef.current = 0;
      }
    }
    skipPauseRef.current = false;
    setCountdown(0);
  }, []);

  const stopSession = useCallback(() => {
    cancelledRef.current = true;
    skipPauseRef.current = true;
    bonusSecondsRef.current = 0;
    if (untimedResolverRef.current) {
      const resolve = untimedResolverRef.current;
      untimedResolverRef.current = null;
      resolve();
    }
    stopSpeaking();
    setIsWaitingUntimed(false);
    setPhase("idle");
    setCountdown(0);
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      untimedResolverRef.current?.();
      stopSpeaking();
    };
  }, []);

  const runFromIndex = useCallback(
    async (startIndex: number) => {
      cancelledRef.current = false;

      for (let i = startIndex; i < data.drills.length; i++) {
        if (cancelledRef.current) return;
        const current = data.drills[i];
        setDrillIdx(i);
        setShowModelText(false);

        // 1. Narrate prompt
        setPhase("narrating");
        await speakText(current.narratorPrompt, { speed: speedRef.current });
        if (cancelledRef.current) return;

        // 2. Generous word-count-scaled (or untimed) speaking pause
        playCueTone("speak");
        setPhase("speak_pause");
        const speakSec = computeComfortablePauseSeconds(
          {
            kind: "guided_reply",
            pauseSeconds: current.pauseSeconds || 12,
            shadowSeconds: 7,
            modelAnswer: current.modelProResponse,
            spokenPrompt: current.narratorPrompt,
          },
          paceModeRef.current,
          false
        );
        await waitPause(speakSec);
        if (cancelledRef.current) return;

        // 3. Model pro phrasing
        setShowModelText(true);
        playCueTone("compare");
        setPhase("modeling");
        await speakText(`Listen and compare: ${current.modelProResponse}`, {
          speed: speedRef.current,
        });
        if (cancelledRef.current) return;

        // 4. Comfortable shadow-and-repeat pause
        setPhase("shadow_pause");
        const shadowSec = computeComfortablePauseSeconds(
          {
            kind: "guided_reply",
            pauseSeconds: current.pauseSeconds || 12,
            shadowSeconds: 7,
            modelAnswer: current.modelProResponse,
            spokenPrompt: current.narratorPrompt,
          },
          paceModeRef.current,
          true
        );
        await waitPause(shadowSec);
        if (cancelledRef.current) return;
      }

      if (!cancelledRef.current) {
        setPhase("done");
      }
    },
    [data.drills, waitPause]
  );

  const isRunning = phase !== "idle" && phase !== "done";
  const isInPause = phase === "speak_pause" || phase === "shadow_pause";

  const phaseBanner = (() => {
    switch (phase) {
      case "narrating":
        return { label: "Listening to Prompt", tone: "text-[var(--accent-sky)]" };
      case "speak_pause":
        return {
          label: isWaitingUntimed
            ? "Speak Your Professional Answer Aloud — Tap Done When Ready"
            : `Speak Your Professional Answer Aloud (${countdown}s)`,
          tone: "text-amber-500",
        };
      case "modeling":
        return {
          label: "Model Executive Phrasing — Listen Closely",
          tone: "text-[var(--accent-emerald)]",
        };
      case "shadow_pause":
        return {
          label: isWaitingUntimed
            ? "Shadow & Repeat Aloud — Tap Done When Ready"
            : `Shadow & Repeat Aloud Now (${countdown}s)`,
          tone: "text-[var(--accent-emerald)]",
        };
      case "done":
        return { label: "Session Complete!", tone: "text-emerald-500" };
      default:
        return { label: "Ready for Hands-Free Audio Loop", tone: "text-[var(--text-muted)]" };
    }
  })();

  return (
    <div className="space-y-6">
      {/* Audio Studio Card */}
      <div className="studio-card rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-sky)]">
            <Headphones className="w-4 h-4" /> Hands-Free Pimsleur Fluency Loop
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PACE_MODES.map((p) => (
              <button
                key={p.mode}
                type="button"
                onClick={() => setPaceMode(p.mode)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  paceMode === p.mode
                    ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-muted)]"
                }`}
              >
                {p.label}
              </button>
            ))}
            <span className="w-px h-4 bg-[var(--border-hairline)] mx-1" />
            {[0.85, 1.0, 1.15].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSpeed(spd)}
                className={`px-2 py-1 rounded-lg font-mono text-[11px] font-semibold border transition-colors ${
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

        {/* Drill Progress Dots */}
        <div className="flex items-center gap-2">
          {data.drills.map((d, i) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                stopSession();
                setDrillIdx(i);
                setShowModelText(false);
              }}
              className={`h-2 flex-1 rounded-full transition-all ${
                i < drillIdx || phase === "done"
                  ? "bg-[var(--accent-emerald)]"
                  : i === drillIdx
                    ? "bg-[var(--accent-sky)]"
                    : "bg-[var(--bg-subtle)]"
              }`}
              aria-label={`Jump to drill ${i + 1}`}
            />
          ))}
        </div>

        {/* Animated Phase Visualizer */}
        <div className="py-6 px-4 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center space-y-4">
          <div className="flex items-center justify-center gap-1.5 h-10">
            {isRunning ? (
              <>
                <span className="w-1.5 h-6 rounded-full bg-[var(--accent-emerald)] animate-wave-1" />
                <span className="w-1.5 h-9 rounded-full bg-[var(--accent-sky)] animate-wave-2" />
                <span className="w-1.5 h-7 rounded-full bg-[var(--accent-emerald)] animate-wave-3" />
                <span className="w-1.5 h-10 rounded-full bg-amber-500 animate-wave-4" />
                <span className="w-1.5 h-6 rounded-full bg-[var(--accent-sky)] animate-wave-5" />
              </>
            ) : phase === "done" ? (
              <CheckCircle2 className="w-10 h-10 text-emerald-500" />
            ) : (
              <Headphones className="w-9 h-9 text-[var(--text-muted)]" />
            )}
          </div>

          <p className={`text-sm font-bold tracking-tight ${phaseBanner.tone}`}>
            {phaseBanner.label}
          </p>

          {isInPause && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!isWaitingUntimed && (
                <button
                  type="button"
                  onClick={handleAddFiveSeconds}
                  className="btn-tactile inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/35"
                >
                  <Plus className="w-3.5 h-3.5" /> +5s More Time
                </button>
              )}
              <button
                type="button"
                onClick={handleDoneSpeaking}
                className="btn-tactile inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-[var(--accent-emerald)] text-white"
              >
                {phase === "shadow_pause" ? "Next Drill" : "Done Speaking · Hear Model"}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {drill && phase !== "done" && (
            <div className="max-w-xl mx-auto space-y-3 pt-1">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[11px] font-semibold">
                Drill {drillIdx + 1} / {data.drills.length} · {drill.conceptTag}
              </span>
              <h3 className="text-base sm:text-lg font-bold leading-snug">
                {drill.narratorPrompt}
              </h3>
              <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                {drill.laymanCue}
              </p>
            </div>
          )}
        </div>

        {/* Model Pro Phrasing Reveal */}
        {drill && (showModelText || phase === "idle") && phase !== "done" && (
          <div className="p-5 rounded-xl bg-teal-500/[0.07] border border-teal-500/25 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                Model Professional Phrasing
              </span>
              <button
                type="button"
                onClick={() => speakText(drill.modelProResponse, { speed })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-emerald)] hover:underline"
              >
                <Volume2 className="w-3.5 h-3.5" /> Replay Model
              </button>
            </div>
            <p className="text-sm sm:text-base font-semibold leading-relaxed">
              &ldquo;{drill.modelProResponse}&rdquo;
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {drill.breakdownNote}
            </p>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {phase === "done" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setDrillIdx(0);
                  setPhase("idle");
                  setShowModelText(false);
                }}
                className="btn-tactile inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold studio-surface"
              >
                <RotateCcw className="w-4 h-4" /> Replay Session
              </button>
              <button
                type="button"
                id="pimsleur-complete-btn"
                onClick={onComplete}
                className="btn-tactile inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
              >
                Save Pimsleur XP
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                id="pimsleur-play-toggle"
                onClick={() =>
                  isRunning ? stopSession() : runFromIndex(drillIdx)
                }
                className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
              >
                {isRunning ? (
                  <>
                    <Pause className="w-4 h-4" /> Pause Hands-Free Loop
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" /> Start Hands-Free Audio
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowModelText((v) => !v)}
                className="btn-tactile px-4 py-3 rounded-xl text-xs font-semibold studio-surface"
              >
                {showModelText ? "Hide Model" : "Peek Model"}
              </button>

              {drillIdx + 1 < data.drills.length && (
                <button
                  type="button"
                  onClick={() => {
                    stopSession();
                    setDrillIdx((i) => i + 1);
                    setShowModelText(false);
                  }}
                  className="btn-tactile inline-flex items-center gap-1.5 px-4 py-3 rounded-xl text-xs font-semibold studio-surface"
                >
                  <SkipForward className="w-3.5 h-3.5" /> Next Drill
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
