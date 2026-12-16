"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Mic,
  Repeat,
  RotateCcw,
  Volume2,
  Zap,
} from "lucide-react";
import { AppShell, type ProfileSummary } from "@/components/AppShell";
import { SpeakOrTypeInput } from "@/components/SpeakOrTypeInput";
import { RegisterCoachingCard } from "@/components/RegisterCoachingCard";
import { apiFetch, speakText } from "@/lib/client-audio";
import type { MemoryStrength } from "@/lib/srs";
import type { CoachingEvaluation } from "@/lib/types";

interface SrsCard {
  id: number;
  term: string;
  phoneticHint: string;
  laymanEquivalent: string;
  technicalDefinition: string;
  proUsageExample: string;
  masteryLevel: number;
  intervalDays: number;
  courseTitle: string;
  targetPersona?: string;
  targetAudience?: string;
  memoryStrength?: MemoryStrength;
}

interface LightningQuestion {
  id: string;
  termId: number;
  laymanCue: string;
  technicalHint: string;
  options: string[];
  correctOption: string;
  proExample: string;
}

export default function ReviewPage() {
  const [tab, setTab] = useState<"srs" | "lightning">("srs");
  const [profile, setProfile] = useState<ProfileSummary | null>(null);

  // SRS state
  const [queue, setQueue] = useState<SrsCard[]>([]);
  const [isAllCaughtUp, setIsAllCaughtUp] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [srsMode, setSrsMode] = useState<"production" | "quick_flip">("production");
  const [revealed, setRevealed] = useState(false);
  const [userSentence, setUserSentence] = useState("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<CoachingEvaluation | null>(null);
  const [srsReviewed, setSrsReviewed] = useState(0);
  const [loadingSrs, setLoadingSrs] = useState(true);

  // Lightning Round state
  const [questions, setQuestions] = useState<LightningQuestion[]>([]);
  const [blitzActive, setBlitzActive] = useState(false);
  const [blitzDone, setBlitzDone] = useState(false);
  const [qIdx, setQIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [blitzXp, setBlitzXp] = useState<number | null>(null);
  const [lastFeedback, setLastFeedback] = useState<"correct" | "wrong" | null>(
    null
  );

  const loadSrs = useCallback(async () => {
    try {
      const [srsRes, profRes] = await Promise.all([
        apiFetch("/api/srs", { cache: "no-store" }),
        apiFetch("/api/profile", { cache: "no-store" }),
      ]);
      const srsJson = (await srsRes.json()) as {
        queue?: SrsCard[];
        isAllCaughtUp?: boolean;
      };
      const profJson = (await profRes.json()) as { profile?: ProfileSummary };
      setQueue(srsJson.queue || []);
      setIsAllCaughtUp(Boolean(srsJson.isAllCaughtUp));
      setCardIdx(0);
      setRevealed(false);
      setUserSentence("");
      setEvaluation(null);
      if (profJson.profile) setProfile(profJson.profile);
    } finally {
      setLoadingSrs(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadSrs();
    })();
    return () => {
      active = false;
    };
  }, [loadSrs]);

  const finishBlitz = useCallback(
    async (finalCorrect: number, finalTotal: number) => {
      setBlitzActive(false);
      setBlitzDone(true);
      const res = await apiFetch("/api/lightning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          correctCount: finalCorrect,
          totalAnswered: finalTotal,
        }),
      });
      const json = (await res.json()) as {
        xpEarned?: number;
        profile?: ProfileSummary;
      };
      if (json.xpEarned !== undefined) setBlitzXp(json.xpEarned);
      if (json.profile) setProfile(json.profile);
    },
    []
  );

  // Countdown timer for Lightning Round
  useEffect(() => {
    if (!blitzActive) return;
    const timer = setTimeout(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(0);
        void finishBlitz(correctCount, answeredCount);
      } else {
        setSecondsLeft((s) => s - 1);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [blitzActive, secondsLeft, finishBlitz, correctCount, answeredCount]);

  const handleEvaluateSpokenSrs = async () => {
    const card = queue[cardIdx];
    if (!card || userSentence.trim().length < 3) return;
    setIsEvaluating(true);
    try {
      const res = await apiFetch("/api/coach/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: `Active spoken production review for ${card.courseTitle}. Use the target term naturally in a workplace sentence.`,
          laymanPrompt: card.laymanEquivalent,
          userResponse: userSentence,
          targetTerms: [card.term],
          sampleProAnswer: card.proUsageExample,
          targetPersona: card.targetPersona || "Senior Domain Practitioner",
          targetAudience: card.targetAudience || "Cross-Functional Stakeholders",
        }),
      });
      const json = (await res.json()) as { evaluation?: CoachingEvaluation };
      if (json.evaluation) {
        setEvaluation(json.evaluation);
        setRevealed(true);
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleGradeSrs = async (quality: number) => {
    const card = queue[cardIdx];
    if (!card) return;
    const res = await apiFetch("/api/srs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ termId: card.id, quality }),
    });
    const json = (await res.json()) as { profile?: ProfileSummary };
    if (json.profile) setProfile(json.profile);

    setSrsReviewed((c) => c + 1);
    setRevealed(false);
    setUserSentence("");
    setEvaluation(null);
    if (cardIdx + 1 < queue.length) {
      setCardIdx((i) => i + 1);
    } else {
      setCardIdx(queue.length);
    }
  };

  const startBlitz = async () => {
    const res = await apiFetch("/api/lightning", { cache: "no-store" });
    const json = (await res.json()) as { questions?: LightningQuestion[] };
    setQuestions(json.questions || []);
    setQIdx(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setCombo(0);
    setSecondsLeft(60);
    setBlitzXp(null);
    setBlitzDone(false);
    setBlitzActive(true);
  };

  const handleBlitzAnswer = (option: string) => {
    const q = questions[qIdx];
    if (!q || !blitzActive) return;
    const ok = option === q.correctOption;
    const nextCorrect = correctCount + (ok ? 1 : 0);
    const nextTotal = answeredCount + 1;
    setCorrectCount(nextCorrect);
    setAnsweredCount(nextTotal);
    setCombo(ok ? combo + 1 : 0);
    setLastFeedback(ok ? "correct" : "wrong");
    setTimeout(() => setLastFeedback(null), 350);

    if (qIdx + 1 < questions.length) {
      setQIdx((i) => i + 1);
    } else {
      finishBlitz(nextCorrect, nextTotal);
    }
  };

  const currentCard = queue[cardIdx];
  const currentQ = questions[qIdx];

  return (
    <AppShell profile={profile} dueReviews={isAllCaughtUp ? 0 : queue.length}>
      <div className="space-y-6 max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Retention &amp; Speed Drills
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Ordered by Half-Life memory decay—rescue fading terms with active
              spoken production or 60-second precision sprints.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="tab-srs"
              onClick={() => setTab("srs")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                tab === "srs"
                  ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                  : "studio-card text-[var(--text-secondary)]"
              }`}
            >
              <Repeat className="w-3.5 h-3.5" /> SRS Queue
            </button>
            <button
              type="button"
              id="tab-lightning"
              onClick={() => setTab("lightning")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                tab === "lightning"
                  ? "bg-amber-500 text-white border-amber-500"
                  : "studio-card text-[var(--text-secondary)]"
              }`}
            >
              <Zap className="w-3.5 h-3.5" /> 60s Lightning Blitz
            </button>
          </div>
        </div>

        {/* TAB 1: SM-2 + HALF-LIFE SPACED REPETITION */}
        {tab === "srs" && (
          <div className="space-y-4">
            {/* Production vs Quick Flip Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl studio-surface text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                Recall Depth (Bridge Recognition → Production):
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  id="srs-mode-production"
                  onClick={() => setSrsMode("production")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold border ${
                    srsMode === "production"
                      ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                      : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  <Mic className="w-3 h-3" /> Spoken Production
                </button>
                <button
                  type="button"
                  id="srs-mode-quickflip"
                  onClick={() => setSrsMode("quick_flip")}
                  className={`px-3 py-1 rounded-lg font-bold border ${
                    srsMode === "quick_flip"
                      ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                      : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Quick Flip
                </button>
              </div>
            </div>

            {loadingSrs ? (
              <div className="h-64 rounded-2xl studio-surface animate-pulse" />
            ) : currentCard ? (
              <div className="studio-card rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    {currentCard.courseTitle} · Card {cardIdx + 1} of{" "}
                    {queue.length}
                  </span>
                  <div className="flex items-center gap-2">
                    {currentCard.memoryStrength && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400 font-mono text-[11px] font-semibold">
                        <Activity className="w-3 h-3" />
                        Recall {currentCard.memoryStrength.recallPct}% · h=
                        {currentCard.memoryStrength.halfLifeDays}d
                      </span>
                    )}
                    <span className="font-mono font-semibold text-[var(--accent-emerald)]">
                      Mastery {currentCard.masteryLevel}%
                    </span>
                  </div>
                </div>

                {/* Front of Card: Layman Cue */}
                <div className="p-5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2 text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    {srsMode === "production"
                      ? "Tier 3 Production · Speak or Write a Live Workplace Sentence for This Concept"
                      : "Say the Professional Term & Example Sentence Aloud"}
                  </span>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                    &ldquo;{currentCard.laymanEquivalent}&rdquo;
                  </h2>
                </div>

                {/* Spoken Production Input before reveal */}
                {srsMode === "production" && !revealed && (
                  <div className="space-y-3">
                    <SpeakOrTypeInput
                      value={userSentence}
                      onChange={setUserSentence}
                      onSubmit={handleEvaluateSpokenSrs}
                      isSubmitting={isEvaluating}
                      placeholder="Say or type how you'd express this professionally in a meeting..."
                      submitLabel="Check Spoken Production"
                      inputId="srs-production-input"
                    />
                    <div className="flex justify-center">
                      <button
                        type="button"
                        id="srs-reveal-btn"
                        onClick={() => setRevealed(true)}
                        className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] underline"
                      >
                        Skip coaching &amp; reveal answer directly
                      </button>
                    </div>
                  </div>
                )}

                {srsMode === "quick_flip" && !revealed && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      id="srs-reveal-btn"
                      onClick={() => setRevealed(true)}
                      className="btn-tactile px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
                    >
                      Reveal Technical Term &amp; Audio
                    </button>
                  </div>
                )}

                {revealed && (
                  <div className="space-y-5">
                    {evaluation && <RegisterCoachingCard evaluation={evaluation} />}

                    <div className="p-5 rounded-2xl bg-teal-500/[0.07] border border-teal-500/25 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xl font-extrabold text-[var(--accent-emerald)]">
                            {currentCard.term}
                          </h3>
                          {currentCard.phoneticHint && (
                            <span className="text-xs font-mono text-[var(--text-muted)]">
                              /{currentCard.phoneticHint}/
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              `${currentCard.term}. ${currentCard.proUsageExample}`
                            )
                          }
                          className="btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-emerald)] text-white"
                        >
                          <Volume2 className="w-3.5 h-3.5" /> Listen
                        </button>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {currentCard.technicalDefinition}
                      </p>
                      <p className="text-sm font-medium italic border-t border-teal-500/20 pt-2.5">
                        &ldquo;{currentCard.proUsageExample}&rdquo;
                      </p>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-center text-xs font-semibold text-[var(--text-muted)]">
                        How effortlessly did you recall &amp; say it? (Updates memory half-life)
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => handleGradeSrs(1)}
                          className="btn-tactile py-2.5 rounded-xl text-xs font-bold bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/25"
                        >
                          Again (10m)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGradeSrs(3)}
                          className="btn-tactile py-2.5 rounded-xl text-xs font-bold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25"
                        >
                          Hard (1d)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGradeSrs(4)}
                          className="btn-tactile py-2.5 rounded-xl text-xs font-bold bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] border border-teal-500/30"
                        >
                          Good (+3d)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGradeSrs(5)}
                          className="btn-tactile py-2.5 rounded-xl text-xs font-bold bg-[var(--accent-emerald)] text-white"
                        >
                          Fluent (+6d)
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="studio-card rounded-2xl p-8 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <h2 className="text-xl font-bold">
                  Review Session Complete ({srsReviewed} cards reinforced)
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Your memory half-lives and SM-2 intervals have been extended.
                  Ready for a 60-second precision sprint?
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={loadSrs}
                    className="btn-tactile inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold studio-surface"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Practice More Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("lightning")}
                    className="btn-tactile inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 text-white"
                  >
                    <Zap className="w-3.5 h-3.5" /> Launch Lightning Blitz
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: 60s LIGHTNING BLITZ */}
        {tab === "lightning" && (
          <div className="studio-card rounded-2xl p-6 sm:p-8 space-y-6">
            {!blitzActive && !blitzDone && (
              <div className="text-center space-y-4 py-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                  <Zap className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-extrabold tracking-tight">
                  60-Second Layman → Pro Lightning Blitz
                </h2>
                <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                  Rapid-fire terminology reflexes: see the casual phrasing and
                  tap the exact professional term before the clock runs out.
                </p>
                <button
                  type="button"
                  id="start-lightning-btn"
                  onClick={startBlitz}
                  className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-amber-500 text-white hover:opacity-95"
                >
                  <Zap className="w-4 h-4" /> Start 60s Sprint
                </button>
              </div>
            )}

            {blitzActive && currentQ && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-mono text-sm font-bold text-amber-500">
                    <Clock className="w-4 h-4" /> {secondsLeft}s
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono font-bold">
                    <span>
                      Score: {correctCount}/{answeredCount}
                    </span>
                    {combo >= 2 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500">
                        <Flame className="w-3.5 h-3.5" /> {combo}x
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className={`p-5 rounded-2xl border transition-colors ${
                    lastFeedback === "correct"
                      ? "bg-emerald-500/10 border-emerald-500"
                      : lastFeedback === "wrong"
                        ? "bg-rose-500/10 border-rose-500"
                        : "bg-[var(--bg-elevated)] border-[var(--border-hairline)]"
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Upgrade This Layman Phrase
                  </span>
                  <h3 className="text-lg font-bold mt-1">
                    &ldquo;{currentQ.laymanCue}&rdquo;
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {currentQ.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleBlitzAnswer(opt)}
                      className="btn-tactile p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent-emerald)] text-left font-mono text-sm font-semibold"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {blitzDone && (
              <div className="text-center space-y-4 py-4">
                <Award className="w-11 h-11 text-[var(--accent-emerald)] mx-auto" />
                <h2 className="text-2xl font-extrabold tracking-tight">
                  Blitz Finished: {correctCount}/{answeredCount} Correct
                </h2>
                {blitzXp !== null && (
                  <p className="font-mono text-sm font-bold text-[var(--accent-emerald)]">
                    +{blitzXp} XP Awarded!
                  </p>
                )}
                <button
                  type="button"
                  onClick={startBlitz}
                  className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-amber-500 text-white"
                >
                  <RotateCcw className="w-4 h-4" /> Run Another Sprint
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
