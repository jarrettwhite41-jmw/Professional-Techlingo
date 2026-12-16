"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Volume2,
  XCircle,
} from "lucide-react";
import type { Stage1Data } from "@/lib/types";
import { speakText } from "@/lib/client-audio";

export function Stage1Player({
  data,
  onComplete,
}: {
  data: Stage1Data;
  onComplete: (result: {
    accuracyScore: number;
    passed: boolean;
    heartsLost: number;
  }) => void;
}) {
  const [step, setStep] = useState<"brief" | "drills">("brief");
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | boolean | null>(
    null
  );
  const [checked, setChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [heartsLost, setHeartsLost] = useState(0);

  const exercise = data.exercises[index];
  const progressPct =
    step === "brief"
      ? 10
      : Math.round(((index + (checked ? 1 : 0)) / Math.max(1, data.exercises.length)) * 100);

  if (step === "brief") {
    return (
      <div className="space-y-6">
        <div className="studio-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                <BookOpen className="w-3.5 h-3.5" /> Stage 1 · Layman Intuition Brief
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {data.conceptBrief.headline}
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                speakText(
                  `${data.conceptBrief.headline}. ${data.conceptBrief.plainEnglish} ${data.conceptBrief.analogy}`
                )
              }
              className="btn-tactile shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold studio-surface hover:border-[var(--border-strong)]"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
              Listen
            </button>
          </div>

          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-primary)]">
            {data.conceptBrief.plainEnglish}
          </p>

          <div className="p-4 rounded-xl bg-[var(--accent-amber-soft)] border border-amber-500/20 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              <Lightbulb className="w-3.5 h-3.5" /> Everyday Mental Model
            </span>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {data.conceptBrief.analogy}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Why Upgrading Your Register Matters Here
            </span>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {data.conceptBrief.whyItMatters}
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Core Takeaways
            </span>
            <ul className="space-y-2">
              {data.conceptBrief.keyTakeaways.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-emerald)] shrink-0 mt-0.5" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            id="stage1-start-drills"
            onClick={() => setStep("drills")}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white hover:opacity-95"
          >
            Start Intuition Checks ({data.exercises.length})
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const isCorrect =
    exercise.type === "mcq"
      ? selectedOption === exercise.correctIndex
      : selectedOption === exercise.isTrue;

  const handleCheck = () => {
    if (selectedOption === null || checked) return;
    setChecked(true);
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
    } else {
      setHeartsLost((h) => h + 1);
    }
  };

  const handleNext = () => {
    if (index + 1 < data.exercises.length) {
      setIndex((i) => i + 1);
      setSelectedOption(null);
      setChecked(false);
    } else {
      const pct = Math.round(
        (correctCount / Math.max(1, data.exercises.length)) * 100
      );
      onComplete({
        accuracyScore: pct,
        passed: pct >= 50,
        heartsLost,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
          <span>
            Intuition Check {index + 1} of {data.exercises.length}
          </span>
          <span className="font-mono">{progressPct}%</span>
        </div>
        <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent-emerald)] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="studio-card rounded-2xl p-6 space-y-5">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight leading-snug">
          {exercise.type === "mcq" ? exercise.prompt : exercise.statement}
        </h2>

        {exercise.type === "mcq" ? (
          <div className="space-y-2.5">
            {exercise.options.map((opt, optIdx) => {
              const chosen = selectedOption === optIdx;
              const isAnswer = optIdx === exercise.correctIndex;
              let stateClasses =
                "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]";
              if (checked) {
                if (isAnswer) {
                  stateClasses =
                    "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300";
                } else if (chosen && !isAnswer) {
                  stateClasses =
                    "bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300";
                }
              } else if (chosen) {
                stateClasses =
                  "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]";
              }

              return (
                <button
                  key={optIdx}
                  type="button"
                  disabled={checked}
                  onClick={() => setSelectedOption(optIdx)}
                  className={`w-full text-left px-4 py-3.5 rounded-xl border text-sm font-medium transition-all flex items-center gap-3 ${stateClasses}`}
                >
                  <span className="w-6 h-6 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center font-mono text-xs shrink-0">
                    {String.fromCharCode(65 + optIdx)}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {[true, false].map((val) => {
              const chosen = selectedOption === val;
              const isAnswer = val === exercise.isTrue;
              let stateClasses =
                "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]";
              if (checked) {
                if (isAnswer) {
                  stateClasses =
                    "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300";
                } else if (chosen && !isAnswer) {
                  stateClasses =
                    "bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300";
                }
              } else if (chosen) {
                stateClasses =
                  "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]";
              }
              return (
                <button
                  key={String(val)}
                  type="button"
                  disabled={checked}
                  onClick={() => setSelectedOption(val)}
                  className={`py-4 rounded-xl border text-sm font-bold transition-all ${stateClasses}`}
                >
                  {val ? "True" : "False"}
                </button>
              );
            })}
          </div>
        )}

        {checked && (
          <div
            className={`p-4 rounded-xl border text-sm space-y-1 ${
              isCorrect
                ? "bg-emerald-500/10 border-emerald-500/30"
                : "bg-rose-500/10 border-rose-500/30"
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {isCorrect ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Spot on!
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-500" />
                  Not quite — here&apos;s the nuance:
                </>
              )}
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              {exercise.explanation}
            </p>
          </div>
        )}
      </div>

      <div className="flex justify-end">
        {!checked ? (
          <button
            type="button"
            id="stage1-check-btn"
            disabled={selectedOption === null}
            onClick={handleCheck}
            className="btn-tactile px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-45"
          >
            Check Answer
          </button>
        ) : (
          <button
            type="button"
            id="stage1-next-btn"
            onClick={handleNext}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
          >
            {index + 1 < data.exercises.length ? "Next Question" : "Complete Stage 1"}
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
