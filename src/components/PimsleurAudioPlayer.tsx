"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
} from "lucide-react";
import type { PimsleurData } from "@/lib/types";
import { speakText, stopSpeaking } from "@/lib/client-audio";

type Phase = "idle" | "narrating" | "speak_pause" | "modeling" | "shadow_pause" | "done";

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
  const [speed, setSpeed] = useState(1.0);
  const [showModelText, setShowModelText] = useState(false);

  const cancelledRef = useRef(false);
  const drill = data.drills[drillIdx];

  const sleepWithCountdown = useCallback(async (seconds: number) => {
    for (let s = seconds; s > 0; s--) {
      if (cancelledRef.current) return;
      setCountdown(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCountdown(0);
  }, []);

  const stopSession = useCallback(() => {
    cancelledRef.current = true;
    stopSpeaking();
    setPhase("idle");
    setCountdown(0);
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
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
        await speakText(current.narratorPrompt, { speed });
        if (cancelledRef.current) return;

        // 2. Hands-free pause for user to speak aloud
        setPhase("speak_pause");
        await sleepWithCountdown(current.pauseSeconds || 7);
        if (cancelledRef.current) return;

        // 3. Model pro phrasing
        setShowModelText(true);
        setPhase("modeling");
        await speakText(`Listen and compare: ${current.modelProResponse}`, {
          speed,
        });
        if (cancelledRef.current) return;

        // 4. Short shadow-and-repeat pause
        setPhase("shadow_pause");
        await sleepWithCountdown(4);
        if (cancelledRef.current) return;
      }

      if (!cancelledRef.current) {
        setPhase("done");
      }
    },
    [data.drills, sleepWithCountdown, speed]
  );

  const isRunning = phase !== "idle" && phase !== "done";

  const phaseBanner = (() => {
    switch (phase) {
      case "narrating":
        return { label: "Listening to Prompt", tone: "text-[var(--accent-sky)]" };
      case "speak_pause":
        return {
          label: `Speak Your Professional Answer Aloud (${countdown}s)`,
          tone: "text-amber-500",
        };
      case "modeling":
        return {
          label: "Model Executive Phrasing — Listen Closely",
          tone: "text-[var(--accent-emerald)]",
        };
      case "shadow_pause":
        return {
          label: `Shadow & Repeat Aloud Now (${countdown}s)`,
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
          <div className="flex items-center gap-1.5">
            {[0.85, 1.0, 1.15].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSpeed(spd)}
                className={`px-2.5 py-1 rounded-lg font-mono text-xs font-semibold border transition-colors ${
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
