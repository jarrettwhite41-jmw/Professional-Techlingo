"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  Briefcase,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AppShell, type ProfileSummary } from "@/components/AppShell";
import { SpeakOrTypeInput } from "@/components/SpeakOrTypeInput";
import { RegisterCoachingCard } from "@/components/RegisterCoachingCard";
import {
  DIALOGUE_PRESETS,
  type ActiveDialogueBrief,
  type DialogueModeId,
  type DialoguePressure,
  type DialogueTurnResponse,
} from "@/lib/dialogue";
import type { CoachingEvaluation, RoleplayTurn } from "@/lib/types";
import { apiFetch, speakText, stopSpeaking } from "@/lib/client-audio";

interface CourseOption {
  id: number;
  title: string;
  domain: string;
}

export default function DialogueLabPage() {
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);

  // Setup configuration
  const [mode, setMode] = useState<DialogueModeId>("tech_interview");
  const [pressure, setPressure] = useState<DialoguePressure>("realistic");
  const [coachingStyle, setCoachingStyle] = useState<
    "guided" | "live" | "debrief"
  >("guided");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [customContext, setCustomContext] = useState("");

  // Active session state
  const [phase, setPhase] = useState<"setup" | "active" | "debrief">("setup");
  const [starting, setStarting] = useState(false);
  const [brief, setBrief] = useState<ActiveDialogueBrief | null>(null);
  const [turns, setTurns] = useState<RoleplayTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [currentHint, setCurrentHint] = useState<string>("");
  const [showHint, setShowHint] = useState(false);
  const [usedTerms, setUsedTerms] = useState<Set<string>>(new Set());
  const [latestCoaching, setLatestCoaching] =
    useState<CoachingEvaluation | null>(null);
  const [conversationEnded, setConversationEnded] = useState(false);
  const [xpAwarded, setXpAwarded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCourses = useCallback(async () => {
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
      if (active) await loadCourses();
    })();
    return () => {
      active = false;
      stopSpeaking();
    };
  }, [loadCourses]);

  const handleStartSession = async () => {
    setError(null);
    setStarting(true);
    stopSpeaking();
    try {
      const res = await apiFetch("/api/dialogue/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: selectedCourseId,
          mode,
          pressure,
          customContext: customContext.trim() || undefined,
        }),
      });
      const text = await res.text();
      let json: { brief?: ActiveDialogueBrief; error?: string } = {};
      try {
        json = JSON.parse(text) as { brief?: ActiveDialogueBrief; error?: string };
      } catch {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Could not launch conversation");
      }

      setBrief(json.brief);
      setTurns([
        {
          role: "partner",
          content: json.brief.openingLine,
          timestamp: new Date().toISOString(),
        },
      ]);
      setCurrentHint(json.brief.starterHints?.[0] || "");
      setShowHint(coachingStyle === "guided");
      setUsedTerms(new Set());
      setLatestCoaching(null);
      setConversationEnded(false);
      setXpAwarded(null);
      setDraft("");
      setPhase("active");

      if (autoSpeak) {
        void speakText(json.brief.openingLine);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start dialogue"
      );
    } finally {
      setStarting(false);
    }
  };

  const handleSendTurn = async () => {
    if (!brief || draft.trim().length < 3 || sending) return;
    const message = draft.trim();
    setDraft("");
    setShowHint(false);
    setError(null);
    setSending(true);
    stopSpeaking();

    const userTurn: RoleplayTurn = {
      role: "user",
      content: message,
      timestamp: new Date().toISOString(),
    };
    setTurns((prev) => [...prev, userTurn]);

    try {
      const res = await apiFetch("/api/dialogue/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief,
          pressure,
          history: turns,
          userMessage: message,
        }),
      });
      const json = (await res.json()) as DialogueTurnResponse & {
        error?: string;
      };
      if (!res.ok || !json.partnerReply) {
        throw new Error(json.error || "Could not process reply");
      }

      setLatestCoaching(json.coaching);
      setUsedTerms((prev) => {
        const next = new Set(prev);
        json.coaching.usedTargetTerms.forEach((t) => next.add(t));
        return next;
      });
      if (json.nextHint) {
        setCurrentHint(json.nextHint);
        if (coachingStyle === "guided") setShowHint(true);
      }

      const updated: RoleplayTurn[] = [
        ...turns,
        { ...userTurn, coaching: json.coaching },
        {
          role: "partner",
          content: json.partnerReply,
          timestamp: new Date().toISOString(),
        },
      ];
      setTurns(updated);

      if (json.isComplete) {
        setConversationEnded(true);
      }

      if (autoSpeak) {
        void speakText(json.partnerReply);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Turn failed");
      setTurns(turns);
      setDraft(message);
    } finally {
      setSending(false);
    }
  };

  const handleEnterDebrief = async () => {
    stopSpeaking();
    const scored = turns.filter((t) => t.role === "user" && t.coaching);
    const avg = (fn: (c: CoachingEvaluation) => number) =>
      scored.length > 0
        ? Math.round(
            scored.reduce((s, t) => s + fn(t.coaching!), 0) / scored.length
          )
        : 78;

    const acc = avg((c) => c.scores.technicalAccuracy);
    const term = avg((c) => c.scores.terminologyPrecision);
    const flu = avg((c) => c.scores.executiveFluency);

    setPhase("debrief");

    const res = await apiFetch("/api/dialogue/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: selectedCourseId,
        mode: `dialogue:${mode}`,
        turnsCount: scored.length,
        accuracyScore: acc,
        terminologyScore: term,
        fluencyScore: flu,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      xpEarned?: number;
      profile?: ProfileSummary;
    };
    if (json.xpEarned !== undefined) setXpAwarded(json.xpEarned);
    if (json.profile) setProfile(json.profile);
  };

  const userTurns = turns.filter((t) => t.role === "user");
  const scoredTurns = userTurns.filter((t) => t.coaching);
  const avgScore = (fn: (c: CoachingEvaluation) => number) =>
    scoredTurns.length > 0
      ? Math.round(
          scoredTurns.reduce((s, t) => s + fn(t.coaching!), 0) /
            scoredTurns.length
        )
      : 0;

  return (
    <AppShell profile={profile}>
      <div className="space-y-6 max-w-4xl">
        {/* SETUP SCREEN */}
        {phase === "setup" && (
          <>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Dialogue &amp; Interview Simulator
              </h1>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Rehearse natural back-and-forth workplace conversations and
                technical interviews by voice or text—with optional Pimsleur-style
                whispered cues so you stay in effortless flow.
              </p>
            </div>

            <div className="studio-card rounded-2xl p-5 sm:p-6 space-y-6">
              {/* Course Grounding */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="dialogue-course-select"
                    className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5"
                  >
                    1. Ground Conversation In Course
                  </label>
                  <select
                    id="dialogue-course-select"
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

                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                    2. Coaching &amp; Flow Style
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "guided", label: "Guided Flow" },
                        { id: "live", label: "Live Coach" },
                        { id: "debrief", label: "Realism" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCoachingStyle(opt.id)}
                        className={`px-2 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                          coachingStyle === opt.id
                            ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)] text-[var(--accent-emerald)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Scenario Presets */}
              <div className="space-y-3">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  3. Choose Day-to-Day or Interview Format
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {DIALOGUE_PRESETS.map((preset) => {
                    const active = mode === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        id={`dialogue-mode-${preset.id}`}
                        onClick={() => setMode(preset.id)}
                        className={`text-left p-3.5 rounded-xl border transition-all ${
                          active
                            ? "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold">
                            {preset.label}
                          </span>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                            {preset.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Custom Context */}
              <div>
                <label
                  htmlFor="dialogue-custom-context"
                  className="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5"
                >
                  {mode === "custom"
                    ? "Describe Your Upcoming Meeting or Interview"
                    : "Optional Focus / Specific Scenario Twist"}
                </label>
                <textarea
                  id="dialogue-custom-context"
                  rows={2}
                  value={customContext}
                  onChange={(e) => setCustomContext(e.target.value)}
                  placeholder="e.g. Tomorrow's Palantir FDE decomposition interview — focus on explaining Ontology writeback and pipeline governance clearly."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none text-sm"
                />
              </div>

              {/* Pressure Dial & Autoplay */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-[var(--border-hairline)]">
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Interviewer / Partner Pressure
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "collaborative", label: "Warm-Up" },
                        { id: "realistic", label: "Realistic Probing" },
                        { id: "bar_raiser", label: "Bar-Raiser Skeptical" },
                      ] as const
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => setPressure(lvl.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          pressure === lvl.id
                            ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAutoSpeak((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl studio-surface text-xs font-semibold"
                >
                  {autoSpeak ? (
                    <>
                      <Volume2 className="w-4 h-4 text-[var(--accent-emerald)]" />
                      Spoken Replies On
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
                      Text-Only Mode
                    </>
                  )}
                </button>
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
                id="start-dialogue-btn"
                disabled={starting}
                onClick={handleStartSession}
                className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-50"
              >
                {starting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Setting Up Conversation...
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-4 h-4" />
                    Start Live Conversation
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* LIVE BACK-AND-FORTH CONVERSATION */}
        {phase === "active" && brief && (
          <>
            <div className="studio-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-emerald)]">
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>{brief.setting}</span>
                    <span className="text-[var(--text-muted)]">·</span>
                    <span className="font-mono text-[var(--text-muted)]">
                      Turn {userTurns.length}/{brief.recommendedTurns}
                    </span>
                  </div>
                  <h1 className="text-xl font-extrabold tracking-tight mt-1">
                    {brief.title}
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Speaking with <strong>{brief.partnerName}</strong> (
                    {brief.partnerRole}) · Your Role:{" "}
                    <strong>{brief.yourRole}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (autoSpeak) stopSpeaking();
                      setAutoSpeak((v) => !v);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold studio-surface inline-flex items-center gap-1.5"
                  >
                    {autoSpeak ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                        Voice On
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        Muted
                      </>
                    )}
                  </button>

                  {currentHint && !conversationEnded && (
                    <button
                      type="button"
                      id="dialogue-rescue-hint-btn"
                      onClick={() => setShowHint((v) => !v)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      {showHint ? "Hide Hint" : "Rescue Hint"}
                    </button>
                  )}

                  {userTurns.length >= 1 && (
                    <button
                      type="button"
                      id="dialogue-end-debrief-btn"
                      onClick={handleEnterDebrief}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--accent-emerald)] text-white"
                    >
                      End &amp; Debrief
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                {brief.objective}
              </p>

              {/* Target Terms Checklist */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
                  Target Vocabulary:
                </span>
                {brief.targetTerms.map((term) => {
                  const hit = usedTerms.has(term);
                  return (
                    <span
                      key={term}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-mono text-xs ${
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

              {showHint && currentHint && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs space-y-1">
                  <span className="font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Rescue Angle — Try Saying:
                  </span>
                  <p className="text-sm text-[var(--text-primary)]">
                    &ldquo;{currentHint}&rdquo;
                  </p>
                </div>
              )}
            </div>

            {/* Transcript */}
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
                          ? `${brief.partnerName} · ${brief.partnerRole}`
                          : `${brief.yourRole} (You)`}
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

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
                {error}
              </div>
            )}

            {!conversationEnded ? (
              <SpeakOrTypeInput
                value={draft}
                onChange={setDraft}
                onSubmit={handleSendTurn}
                isSubmitting={sending}
                placeholder={`Speak or type your reply to ${brief.partnerName}...`}
                submitLabel="Send Reply"
                inputId="dialogue-live-input"
              />
            ) : (
              <div className="studio-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border-emerald-500/40">
                <div>
                  <h2 className="text-base font-bold">
                    Conversation Wrapped Up!
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Review your full Register Coaching Debrief and claim your XP.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleEnterDebrief}
                  className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
                >
                  <Sparkles className="w-4 h-4" /> View Full Debrief
                </button>
              </div>
            )}

            {/* Live Coaching Card (shown in Guided Flow and Live Coach modes) */}
            {coachingStyle !== "debrief" && latestCoaching && (
              <RegisterCoachingCard
                evaluation={latestCoaching}
                onRepeatRequested={() => {
                  document.getElementById("dialogue-live-input-mic")?.click();
                }}
              />
            )}

            {coachingStyle === "debrief" && userTurns.length > 0 && !conversationEnded && (
              <p className="text-center text-xs text-[var(--text-muted)] flex items-center justify-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Interview Realism Mode active — full turn-by-turn Register
                Coaching unlocks in your Post-Session Debrief.
              </p>
            )}
          </>
        )}

        {/* POST-CONVERSATION DEBRIEF */}
        {phase === "debrief" && brief && (
          <div className="space-y-6">
            <div className="studio-card rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center">
                    <Award className="w-6 h-6" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                      Post-Conversation Debrief
                    </h1>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {brief.title} · {scoredTurns.length} evaluated turns ·{" "}
                      {usedTerms.size}/{brief.targetTerms.length} target terms
                      deployed
                    </p>
                  </div>
                </div>
                {xpAwarded !== null && (
                  <span className="px-3.5 py-1.5 rounded-xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] font-mono text-sm font-bold">
                    +{xpAwarded} XP
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: "Technical Accuracy",
                    val: avgScore((c) => c.scores.technicalAccuracy),
                  },
                  {
                    label: "Terminology Precision",
                    val: avgScore((c) => c.scores.terminologyPrecision),
                  },
                  {
                    label: "Executive Fluency",
                    val: avgScore((c) => c.scores.executiveFluency),
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]"
                  >
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {metric.label}
                    </span>
                    <span className="block text-2xl font-mono font-extrabold text-[var(--accent-emerald)] mt-1">
                      {metric.val}/100
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setPhase("setup")}
                  className="btn-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white"
                >
                  <RotateCcw className="w-4 h-4" /> New Conversation
                </button>
              </div>
            </div>

            {/* Turn-by-Turn Coaching Cards */}
            <div className="space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Turn-by-Turn Register Upgrades
              </h2>
              {scoredTurns.map((turn, idx) => (
                <div key={idx} className="space-y-2.5">
                  <div className="p-4 rounded-xl studio-surface text-sm">
                    <span className="block text-[11px] font-mono font-semibold text-[var(--text-muted)] mb-1">
                      Your Turn {idx + 1}
                    </span>
                    <p>&ldquo;{turn.content}&rdquo;</p>
                  </div>
                  {turn.coaching && (
                    <RegisterCoachingCard evaluation={turn.coaching} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
