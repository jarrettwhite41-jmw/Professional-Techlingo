"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CoachingEvaluation, RoleplayTurn, Stage3Data } from "@/lib/types";
import { apiFetch, speakText, stopSpeaking } from "@/lib/client-audio";
import { SpeakOrTypeInput } from "./SpeakOrTypeInput";
import { RegisterCoachingCard } from "./RegisterCoachingCard";

export function Stage3RoleplayPlayer({
  data,
  onComplete,
}: {
  data: Stage3Data;
  onComplete: (result: {
    accuracyScore: number;
    terminologyScore: number;
    fluencyScore: number;
    passed: boolean;
  }) => void;
}) {
  const { scenario } = data;
  const [turns, setTurns] = useState<RoleplayTurn[]>([
    {
      role: "partner",
      content: scenario.openingLine,
      timestamp: new Date().toISOString(),
    },
  ]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isComplete, setIsComplete] = useState(false);
  const [latestCoaching, setLatestCoaching] =
    useState<CoachingEvaluation | null>(null);
  const [usedTermsSet, setUsedTermsSet] = useState<Set<string>>(new Set());

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleSendTurn = async () => {
    if (draft.trim().length < 4 || isSending) return;
    const message = draft.trim();
    setDraft("");
    setIsSending(true);

    const userTurn: RoleplayTurn = {
      role: "user",
      content: message,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);

    try {
      const res = await apiFetch("/api/coach/roleplay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioTitle: scenario.title,
          setting: scenario.setting,
          yourRole: scenario.yourRole,
          aiPartnerRole: scenario.aiPartnerRole,
          objective: scenario.objective,
          targetTerms: scenario.targetTerms,
          proModelResponse: scenario.proModelResponse,
          history: turns,
          userMessage: message,
        }),
      });
      const json = (await res.json()) as {
        coaching?: CoachingEvaluation;
        partnerReply?: string;
        isComplete?: boolean;
      };

      if (json.coaching) {
        setLatestCoaching(json.coaching);
        setUsedTermsSet((prev) => {
          const next = new Set(prev);
          json.coaching!.usedTargetTerms.forEach((t) => next.add(t));
          return next;
        });
      }

      const replyText =
        json.partnerReply ||
        "Thanks for laying that out—can you clarify the primary operational trade-off?";

      const updatedTurns: RoleplayTurn[] = [
        ...turns,
        { ...userTurn, coaching: json.coaching },
        {
          role: "partner",
          content: replyText,
          timestamp: new Date().toISOString(),
        },
      ];
      setTurns(updatedTurns);

      if (json.isComplete) {
        setIsComplete(true);
      }

      if (autoSpeak) {
        speakText(replyText);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleFinish = () => {
    const scoredTurns = turns.filter((t) => t.role === "user" && t.coaching);
    const avg = (getter: (c: CoachingEvaluation) => number) =>
      scoredTurns.length > 0
        ? Math.round(
            scoredTurns.reduce((s, t) => s + getter(t.coaching!), 0) /
              scoredTurns.length
          )
        : 82;

    onComplete({
      accuracyScore: avg((c) => c.scores.technicalAccuracy),
      terminologyScore: avg((c) => c.scores.terminologyPrecision),
      fluencyScore: avg((c) => c.scores.executiveFluency),
      passed: true,
    });
  };

  const userTurnsCount = turns.filter((t) => t.role === "user").length;

  return (
    <div className="space-y-6">
      {/* Scenario Header */}
      <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
              <MessageSquare className="w-3.5 h-3.5" /> Stage 3 · Live AI
              Professional Dialogue
            </span>
            <h2 className="text-xl font-bold tracking-tight mt-1">
              {scenario.title}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {scenario.setting} · You: <strong>{scenario.yourRole}</strong> vs.{" "}
              <strong>{scenario.aiPartnerRole}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (autoSpeak) stopSpeaking();
              setAutoSpeak(!autoSpeak);
            }}
            className="btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold studio-surface"
          >
            {autoSpeak ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                Voice Autoplay On
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                Voice Muted
              </>
            )}
          </button>
        </div>

        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {scenario.objective}
        </p>

        {/* Live Target Vocabulary Checklist */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
            Deploy Naturally:
          </span>
          {scenario.targetTerms.map((term) => {
            const hit = usedTermsSet.has(term);
            return (
              <span
                key={term}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs transition-all ${
                  hit
                    ? "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-semibold"
                    : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
                }`}
              >
                {hit ? <CheckCircle2 className="w-3 h-3" /> : "○"} {term}
              </span>
            );
          })}
        </div>
      </div>

      {/* Conversation Transcript */}
      <div className="space-y-3">
        {turns.map((turn, idx) => (
          <div
            key={idx}
            className={`flex ${
              turn.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={`max-w-[88%] rounded-2xl p-4 space-y-2 ${
                turn.role === "user"
                  ? "bg-[var(--accent-emerald)] text-white"
                  : "studio-card"
              }`}
            >
              <div className="flex items-center justify-between gap-4 text-[11px] font-semibold opacity-80">
                <span>
                  {turn.role === "partner"
                    ? scenario.aiPartnerRole
                    : `${scenario.yourRole} (You)`}
                </span>
                {turn.role === "partner" && (
                  <button
                    type="button"
                    onClick={() => speakText(turn.content)}
                    className="inline-flex items-center gap-1 text-[var(--accent-emerald)] hover:underline"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Play
                  </button>
                )}
              </div>
              <p className="text-sm leading-relaxed">{turn.content}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Input Area */}
      {!isComplete ? (
        <SpeakOrTypeInput
          value={draft}
          onChange={setDraft}
          onSubmit={handleSendTurn}
          isSubmitting={isSending}
          placeholder={`Respond aloud as ${scenario.yourRole}...`}
          submitLabel="Deliver Response"
          inputId="stage3-roleplay-input"
        />
      ) : (
        <div className="studio-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border-emerald-500/40">
          <div>
            <h3 className="text-base font-bold">Dialogue Completed</h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              You completed {userTurnsCount} live rounds and deployed{" "}
              {usedTermsSet.size}/{scenario.targetTerms.length} target terms.
            </p>
          </div>
          <button
            type="button"
            id="stage3-complete-btn"
            onClick={handleFinish}
            className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
          >
            Claim Stage 3 Mastery
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Optional early finish after at least 2 strong turns */}
      {!isComplete && userTurnsCount >= 2 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-semibold text-[var(--accent-emerald)] hover:underline"
          >
            Wrap up dialogue &amp; save progress →
          </button>
        </div>
      )}

      {/* Live Coaching Card for Latest Turn */}
      {latestCoaching && (
        <RegisterCoachingCard
          evaluation={latestCoaching}
          onRepeatRequested={() => {
            document.getElementById("stage3-roleplay-input-mic")?.click();
          }}
        />
      )}
    </div>
  );
}
