"use client";

import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Mic,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CoachingEvaluation } from "@/lib/types";
import { speakText, stopSpeaking } from "@/lib/client-audio";

function ScoreGauge({ label, value }: { label: string; value: number }) {
  const tone =
    value >= 80
      ? "bg-emerald-500 text-emerald-700 dark:text-emerald-400"
      : value >= 65
        ? "bg-amber-500 text-amber-700 dark:text-amber-400"
        : "bg-rose-500 text-rose-700 dark:text-rose-400";

  const barTone =
    value >= 80
      ? "bg-emerald-500"
      : value >= 65
        ? "bg-amber-500"
        : "bg-rose-500";

  return (
    <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
      <div className="flex items-baseline justify-between mb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </span>
        <span className={`font-mono text-sm font-bold ${tone.split(" ").slice(1).join(" ")}`}>
          {value}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barTone}`}
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </div>
    </div>
  );
}

export function RegisterCoachingCard({
  evaluation,
  onRepeatRequested,
}: {
  evaluation: CoachingEvaluation;
  onRepeatRequested?: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);

  const handlePlayPro = async () => {
    if (isPlaying) {
      stopSpeaking();
      setIsPlaying(false);
      return;
    }
    setIsPlaying(true);
    try {
      await speakText(evaluation.upgradedProVersion);
    } finally {
      setIsPlaying(false);
    }
  };

  return (
    <div className="studio-card rounded-2xl p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              evaluation.passed
                ? "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
                : "bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]"
            }`}
          >
            {evaluation.passed ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-bold tracking-tight">
              Structured Register Coaching
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {evaluation.passed
                ? "Executive-ready threshold reached"
                : "Good intuition — sharpen terminology & shadow aloud"}
            </p>
          </div>
        </div>
        <div className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-xs font-bold">
          Overall {evaluation.scores.overall}/100
        </div>
      </div>

      {/* 3-Dimension Rubric */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <ScoreGauge
          label="Technical Accuracy"
          value={evaluation.scores.technicalAccuracy}
        />
        <ScoreGauge
          label="Terminology Precision"
          value={evaluation.scores.terminologyPrecision}
        />
        <ScoreGauge
          label="Executive Fluency"
          value={evaluation.scores.executiveFluency}
        />
      </div>

      {/* Summary Insight */}
      <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
        {evaluation.summaryFeedback}
      </p>

      {/* Layman Phrase Upgrades */}
      {evaluation.phraseUpgrades.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Register Upgrades Detected
          </h4>
          <div className="space-y-2">
            {evaluation.phraseUpgrades.map((item, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium line-through decoration-amber-500/50">
                    &ldquo;{item.userPhrase}&rdquo;
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                    {item.proReplacement}
                  </span>
                </div>
                <p className="text-[var(--text-muted)]">{item.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Target Term Coverage */}
      {(evaluation.usedTargetTerms.length > 0 ||
        evaluation.missingTargetTerms.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {evaluation.usedTargetTerms.map((term) => (
            <span
              key={term}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
            >
              ✓ {term}
            </span>
          ))}
          {evaluation.missingTargetTerms.map((term) => (
            <span
              key={term}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
            >
              + Try: {term}
            </span>
          ))}
        </div>
      )}

      {/* Side-by-Side Upgraded Pro Version with Listen & Repeat */}
      <div className="p-4 rounded-xl bg-teal-500/[0.07] dark:bg-teal-400/[0.08] border border-teal-500/25 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
            Upgraded Pro Version — Listen &amp; Shadow Aloud
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlayPro}
              className="btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-emerald)] text-white hover:opacity-90"
            >
              {isPlaying ? (
                <>
                  <VolumeX className="w-3.5 h-3.5" /> Stop
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" /> Listen
                </>
              )}
            </button>
            {onRepeatRequested && (
              <button
                type="button"
                onClick={onRepeatRequested}
                className="btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Mic className="w-3.5 h-3.5 text-[var(--accent-emerald)]" /> Repeat
                Aloud
              </button>
            )}
          </div>
        </div>
        <p className="text-sm sm:text-[15px] font-medium leading-relaxed text-[var(--text-primary)]">
          &ldquo;{evaluation.upgradedProVersion}&rdquo;
        </p>
      </div>
    </div>
  );
}
