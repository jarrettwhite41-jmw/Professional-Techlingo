"use client";

import { useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import type { CoachingEvaluation } from "@/lib/types";
import { apiFetch } from "@/lib/client-audio";
import { SpeakOrTypeInput } from "./SpeakOrTypeInput";
import { RegisterCoachingCard } from "./RegisterCoachingCard";

export function CheckpointPlayer({
  unitTitle,
  technicalGoal,
  laymanHook,
  sourceExcerpt,
  targetTerms,
  targetPersona,
  targetAudience,
  onComplete,
}: {
  unitTitle: string;
  technicalGoal: string;
  laymanHook: string;
  sourceExcerpt: string;
  targetTerms: string[];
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
  const [response, setResponse] = useState("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<CoachingEvaluation | null>(null);
  const [attempts, setAttempts] = useState(0);

  const handleEvaluate = async () => {
    if (response.trim().length < 4) return;
    setIsEvaluating(true);
    try {
      const res = await apiFetch("/api/coach/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: `Unit Mastery Checkpoint for "${unitTitle}". Goal: ${technicalGoal}`,
          laymanPrompt: laymanHook,
          userResponse: response,
          targetTerms,
          sampleProAnswer:
            sourceExcerpt ||
            `As a ${targetPersona}, I frame ${unitTitle} using ${targetTerms.join(", ")} to align ${targetAudience} on clear operational trade-offs.`,
          targetPersona,
          targetAudience,
        }),
      });
      const json = (await res.json()) as { evaluation?: CoachingEvaluation };
      if (json.evaluation) {
        setEvaluation(json.evaluation);
        setAttempts((a) => a + 1);
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="studio-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          <ShieldCheck className="w-4 h-4" /> Unit Mastery Checkpoint · Unlock Next Unit
        </div>
        <h2 className="text-xl font-bold tracking-tight">
          Deliver a 20-Second Executive Defense of &ldquo;{unitTitle}&rdquo;
        </h2>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Speak or write a cohesive explanation as a{" "}
          <strong className="text-[var(--text-primary)]">{targetPersona}</strong>{" "}
          addressing{" "}
          <strong className="text-[var(--text-primary)]">{targetAudience}</strong>.
          Score 68+ overall to pass the checkpoint and unlock the next unit.
        </p>

        <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Checkpoint Objective
          </span>
          <p className="text-sm text-[var(--text-primary)]">{technicalGoal}</p>
          {targetTerms.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2">
              {targetTerms.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[11px]"
                >
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>

        <SpeakOrTypeInput
          value={response}
          onChange={setResponse}
          onSubmit={handleEvaluate}
          isSubmitting={isEvaluating}
          submitLabel={attempts > 0 ? "Re-attempt Defense" : "Submit Checkpoint Defense"}
          inputId="checkpoint-defense-input"
        />
      </div>

      {evaluation && (
        <>
          <RegisterCoachingCard
            evaluation={evaluation}
            onRepeatRequested={() => {
              setResponse("");
              document.getElementById("checkpoint-defense-input-mic")?.click();
            }}
          />

          <div className="flex justify-end">
            <button
              type="button"
              id="checkpoint-finish-btn"
              onClick={() =>
                onComplete({
                  accuracyScore: evaluation.scores.technicalAccuracy,
                  terminologyScore: evaluation.scores.terminologyPrecision,
                  fluencyScore: evaluation.scores.executiveFluency,
                  passed: evaluation.passed,
                  heartsLost: evaluation.passed ? 0 : 1,
                })
              }
              className={`btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white ${
                evaluation.passed
                  ? "bg-[var(--accent-emerald)]"
                  : "bg-amber-600"
              }`}
            >
              {evaluation.passed
                ? "Claim Checkpoint & Unlock Next Unit"
                : "Save Attempt & Return to Path"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
