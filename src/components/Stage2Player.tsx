"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Volume2,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  CoachingEvaluation,
  Stage2Data,
  Stage2TermMatchExercise,
} from "@/lib/types";
import { apiFetch, speakText } from "@/lib/client-audio";
import { SpeakOrTypeInput } from "./SpeakOrTypeInput";
import { RegisterCoachingCard } from "./RegisterCoachingCard";

function TermMatchBlock({
  exercise,
  onSolved,
}: {
  exercise: Stage2TermMatchExercise;
  onSolved: (mistakes: number) => void;
}) {
  const shuffledRight = useMemo(() => {
    const items = exercise.pairs.map((p) => p.technical);
    return items.sort((a, b) => a.localeCompare(b));
  }, [exercise.pairs]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<Record<string, string>>({});
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);

  const handleRightClick = (technical: string) => {
    if (!selectedLeft) return;
    const expected = exercise.pairs.find(
      (p) => p.layman === selectedLeft
    )?.technical;
    if (expected === technical) {
      const next = { ...matched, [selectedLeft]: technical };
      setMatched(next);
      setSelectedLeft(null);
      if (Object.keys(next).length === exercise.pairs.length) {
        onSolved(mistakes);
      }
    } else {
      setMistakes((m) => m + 1);
      setWrongFlash(technical);
      setTimeout(() => setWrongFlash(null), 500);
    }
  };

  const matchedTechs = new Set(Object.values(matched));

  return (
    <div className="space-y-4">
      <p className="text-xs text-[var(--text-muted)]">
        Tap a layman phrase on the left, then match it with its precise technical
        term on the right.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Layman Phrasing
          </span>
          {exercise.pairs.map((pair) => {
            const isDone = Boolean(matched[pair.layman]);
            const isSelected = selectedLeft === pair.layman;
            return (
              <button
                key={pair.layman}
                type="button"
                disabled={isDone}
                onClick={() => setSelectedLeft(pair.layman)}
                className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm transition-all ${
                  isDone
                    ? "bg-emerald-500/10 border-emerald-500/30 opacity-60"
                    : isSelected
                      ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)] font-semibold"
                      : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                }`}
              >
                {pair.layman}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
            Technical Term
          </span>
          {shuffledRight.map((tech) => {
            const isDone = matchedTechs.has(tech);
            const isWrong = wrongFlash === tech;
            return (
              <button
                key={tech}
                type="button"
                disabled={isDone || !selectedLeft}
                onClick={() => handleRightClick(tech)}
                className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm font-mono font-semibold transition-all ${
                  isDone
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 opacity-65"
                    : isWrong
                      ? "bg-rose-500/15 border-rose-500 text-rose-500"
                      : selectedLeft
                        ? "bg-[var(--bg-surface)] border-[var(--border-strong)] hover:border-[var(--accent-emerald)]"
                        : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] opacity-75"
                }`}
              >
                {isDone ? `✓ ${tech}` : tech}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Stage2Player({
  data,
  targetPersona,
  targetAudience,
  onComplete,
}: {
  data: Stage2Data;
  targetPersona: string;
  targetAudience: string;
  onComplete: (result: {
    accuracyScore: number;
    terminologyScore: number;
    fluencyScore: number;
    passed: boolean;
    heartsLost: number;
  }) => void;
}) {
  const [step, setStep] = useState<"primer" | "drills">("primer");
  const [index, setIndex] = useState(0);

  // Fill precision state
  const [selectedFill, setSelectedFill] = useState<string | null>(null);
  const [fillChecked, setFillChecked] = useState(false);

  // Term match state
  const [matchDone, setMatchDone] = useState(false);

  // Layman-to-pro spoken/typed state
  const [userDraft, setUserDraft] = useState("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<CoachingEvaluation | null>(null);

  // Aggregate scores
  const [scoresAcc, setScoresAcc] = useState<number[]>([]);
  const [scoresTerm, setScoresTerm] = useState<number[]>([]);
  const [scoresFluency, setScoresFluency] = useState<number[]>([]);
  const [heartsLost, setHeartsLost] = useState(0);

  if (step === "primer") {
    return (
      <div className="space-y-6">
        <div className="studio-card rounded-2xl p-6 space-y-5">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
              <Zap className="w-3.5 h-3.5" /> Stage 2 · Technical Precision Primer
            </span>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight mt-1">
              Layman → Professional Register Upgrades
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              {data.registerPrimer.intro}
            </p>
          </div>

          <div className="space-y-3">
            {data.registerPrimer.keyUpgrades.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2.5"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Casual / Layman
                    </span>
                    <p className="text-sm text-[var(--text-secondary)]">
                      &ldquo;{item.layman}&rdquo;
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                        Pro Register
                      </span>
                      <button
                        type="button"
                        onClick={() => speakText(item.pro)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-emerald)] hover:underline"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> Hear
                      </button>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      &ldquo;{item.pro}&rdquo;
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[var(--text-muted)] pt-1 border-t border-[var(--border-hairline)]">
                  {item.why}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            id="stage2-start-drills"
            onClick={() => setStep("drills")}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
          >
            Start Precision &amp; Spoken Drills ({data.exercises.length})
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const exercise = data.exercises[index];
  const progressPct = Math.round(((index + 1) / Math.max(1, data.exercises.length)) * 100);

  const canAdvance =
    (exercise.type === "term_match" && matchDone) ||
    (exercise.type === "fill_precision" && fillChecked) ||
    (exercise.type === "layman_to_pro" && Boolean(evaluation));

  const handleEvaluateLaymanToPro = async () => {
    if (exercise.type !== "layman_to_pro" || userDraft.trim().length < 4) return;
    setIsEvaluating(true);
    try {
      const res = await apiFetch("/api/coach/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: exercise.context,
          laymanPrompt: exercise.laymanPrompt,
          userResponse: userDraft,
          targetTerms: exercise.targetTerms,
          sampleProAnswer: exercise.sampleProAnswer,
          targetPersona,
          targetAudience,
        }),
      });
      const json = (await res.json()) as { evaluation?: CoachingEvaluation };
      if (json.evaluation) {
        setEvaluation(json.evaluation);
        setScoresAcc((a) => [...a, json.evaluation!.scores.technicalAccuracy]);
        setScoresTerm((a) => [...a, json.evaluation!.scores.terminologyPrecision]);
        setScoresFluency((a) => [...a, json.evaluation!.scores.executiveFluency]);
        if (!json.evaluation.passed) setHeartsLost((h) => h + 1);
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleNext = () => {
    if (index + 1 < data.exercises.length) {
      setIndex((i) => i + 1);
      setSelectedFill(null);
      setFillChecked(false);
      setMatchDone(false);
      setUserDraft("");
      setEvaluation(null);
    } else {
      const avg = (arr: number[]) =>
        arr.length > 0
          ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length)
          : 85;
      onComplete({
        accuracyScore: avg(scoresAcc),
        terminologyScore: avg(scoresTerm),
        fluencyScore: avg(scoresFluency),
        passed: true,
        heartsLost,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
          <span>
            Precision Exercise {index + 1} of {data.exercises.length}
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
        {exercise.type === "term_match" && (
          <>
            <div>
              <span className="inline-block px-2 py-0.5 rounded bg-[var(--accent-sky-soft)] text-[var(--accent-sky)] font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5">
                Tier 1 · Recognition
              </span>
              <h2 className="text-lg font-bold tracking-tight">{exercise.prompt}</h2>
            </div>
            <TermMatchBlock
              exercise={exercise}
              onSolved={(mistakes) => {
                setMatchDone(true);
                const score = Math.max(60, 100 - mistakes * 12);
                setScoresTerm((a) => [...a, score]);
                setScoresAcc((a) => [...a, score]);
                if (mistakes >= 2) setHeartsLost((h) => h + 1);
              }}
            />
            {matchDone && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> All terminology pairs matched!
              </div>
            )}
          </>
        )}

        {exercise.type === "fill_precision" && (
          <>
            <div>
              <span className="inline-block px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5">
                Tier 2 · Guided Production
              </span>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Fill the Precision Gap
              </span>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight mt-1 leading-relaxed">
                {exercise.sentenceWithBlank}
              </h2>
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5">
                Layman cue: &ldquo;{exercise.laymanHint}&rdquo;
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {exercise.options.map((opt) => {
                const chosen = selectedFill === opt;
                const isAnswer = opt === exercise.correctOption;
                let cls =
                  "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]";
                if (fillChecked) {
                  if (isAnswer) cls = "bg-emerald-500/15 border-emerald-500";
                  else if (chosen) cls = "bg-rose-500/15 border-rose-500";
                } else if (chosen) {
                  cls =
                    "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]";
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={fillChecked}
                    onClick={() => setSelectedFill(opt)}
                    className={`p-3.5 rounded-xl border text-sm font-mono font-semibold text-left transition-all ${cls}`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {!fillChecked ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!selectedFill}
                  onClick={() => {
                    setFillChecked(true);
                    const ok = selectedFill === exercise.correctOption;
                    setScoresTerm((a) => [...a, ok ? 100 : 50]);
                    if (!ok) setHeartsLost((h) => h + 1);
                  }}
                  className="btn-tactile px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-45"
                >
                  Check Precision
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm space-y-1">
                <div className="flex items-center gap-2 font-bold">
                  {selectedFill === exercise.correctOption ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      Exact match!
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-rose-500" />
                      Best term: {exercise.correctOption}
                    </>
                  )}
                </div>
                <p className="text-[var(--text-secondary)]">
                  {exercise.explanation}
                </p>
              </div>
            )}
          </>
        )}

        {exercise.type === "layman_to_pro" && (
          <div className="space-y-4">
            <div>
              <span className="inline-block px-2 py-0.5 rounded bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5">
                Tier 3 · Free Spoken Production
              </span>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                Spoken / Written Register Upgrade
              </span>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {exercise.context}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Upgrade This Casual Statement Out Loud
                </span>
                <button
                  type="button"
                  onClick={() => speakText(exercise.laymanPrompt)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Play Cue
                </button>
              </div>
              <p className="text-sm sm:text-base font-semibold">
                &ldquo;{exercise.laymanPrompt}&rdquo;
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] mr-1">
                Target Terms:
              </span>
              {exercise.targetTerms.map((term) => (
                <span
                  key={term}
                  className="px-2.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-xs"
                >
                  {term}
                </span>
              ))}
            </div>

            <SpeakOrTypeInput
              value={userDraft}
              onChange={setUserDraft}
              onSubmit={handleEvaluateLaymanToPro}
              isSubmitting={isEvaluating}
              submitLabel={evaluation ? "Re-evaluate Attempt" : "Evaluate Phrasing"}
              inputId={`stage2-l2p-${exercise.id}`}
            />
          </div>
        )}
      </div>

      {evaluation && (
        <RegisterCoachingCard
          evaluation={evaluation}
          onRepeatRequested={() => {
            setUserDraft("");
            document.getElementById(`stage2-l2p-${exercise.id}-mic`)?.click();
          }}
        />
      )}

      {canAdvance && (
        <div className="flex justify-end">
          <button
            type="button"
            id="stage2-next-btn"
            onClick={handleNext}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
          >
            {index + 1 < data.exercises.length
              ? "Continue"
              : "Complete Stage 2"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
