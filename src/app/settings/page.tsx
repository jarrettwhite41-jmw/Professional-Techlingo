"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  Heart,
  KeyRound,
  LogOut,
  Save,
  Shield,
  Volume2,
} from "lucide-react";
import { AppShell, type ProfileSummary } from "@/components/AppShell";
import {
  apiFetch,
  getSavedGeminiKey,
  getSavedOpenAiKey,
  setSavedGeminiKey,
  setSavedOpenAiKey,
  setSavedVoice,
  speakText,
} from "@/lib/client-audio";

const OPENAI_VOICES = [
  { id: "alloy", label: "Alloy (Balanced Executive)" },
  { id: "nova", label: "Nova (Crisp & Energetic)" },
  { id: "onyx", label: "Onyx (Deep & Authoritative)" },
  { id: "sage", label: "Sage (Calm & Instructional)" },
  { id: "echo", label: "Echo (Warm Conversational)" },
  { id: "shimmer", label: "Shimmer (Clear & Articulate)" },
];

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [envInfo, setEnvInfo] = useState<{
    activeProvider: "gemini" | "openai" | "fallback";
    hasAiKey: boolean;
    hasServerGeminiKey: boolean;
    hasServerOpenAiKey: boolean;
    isRemotePostgres: boolean;
    passcodeEnabled: boolean;
  } | null>(null);

  const [displayName, setDisplayName] = useState("Learner");
  const [dailyXpGoal, setDailyXpGoal] = useState(50);
  const [heartsEnabled, setHeartsEnabled] = useState(true);
  const [ttsVoice, setTtsVoice] = useState("alloy");
  const [preferredModel, setPreferredModel] = useState("gemini-4-hydrogen");
  const [geminiByokKey, setGeminiByokKey] = useState("");
  const [openaiByokKey, setOpenaiByokKey] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    const res = await apiFetch("/api/overview", { cache: "no-store" });
    setGeminiByokKey(getSavedGeminiKey());
    setOpenaiByokKey(getSavedOpenAiKey());
    if (!res.ok) return;
    const json = (await res.json()) as {
      profile: ProfileSummary;
      environment: {
        activeProvider: "gemini" | "openai" | "fallback";
        hasAiKey: boolean;
        hasServerGeminiKey: boolean;
        hasServerOpenAiKey: boolean;
        isRemotePostgres: boolean;
        passcodeEnabled: boolean;
      };
    };
    setProfile(json.profile);
    setEnvInfo(json.environment);
    setDisplayName(json.profile.displayName);
    setDailyXpGoal(json.profile.dailyXpGoal);
    setHeartsEnabled(json.profile.heartsEnabled);
    setTtsVoice(json.profile.ttsVoice);
    const loadedModel = json.profile.preferredModel || "gemini-4-hydrogen";
    setPreferredModel(
      loadedModel.startsWith("gemini-2.") ||
        loadedModel === "gemini-4-argon" ||
        loadedModel === "gpt-4o-mini"
        ? json.environment.activeProvider === "openai"
          ? loadedModel
          : "gemini-4-hydrogen"
        : loadedModel
    );
    setSavedVoice(json.profile.ttsVoice);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadSettings();
    })();
    return () => {
      active = false;
    };
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      setSavedGeminiKey(geminiByokKey);
      setSavedOpenAiKey(openaiByokKey);
      setSavedVoice(ttsVoice);

      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          dailyXpGoal,
          heartsEnabled,
          ttsVoice,
          preferredModel,
        }),
      });
      if (res.ok) {
        await loadSettings();
        setSavedNotice("Settings saved cleanly.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRefillHearts = async () => {
    await apiFetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refillHearts: true }),
    });
    await loadSettings();
    setSavedNotice("Hearts refilled to full.");
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <AppShell profile={profile}>
      <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Studio Settings
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Configure daily fluency targets, Strict Mode hearts, Gemini or OpenAI
            coaching models, and voice playback.
          </p>
        </div>

        {/* Learning & Gamification */}
        <section className="studio-card rounded-2xl p-6 space-y-5">
          <h2 className="text-base font-bold tracking-tight">
            Learning &amp; Gamification
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="settings-daily-xp"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Daily XP Goal
              </label>
              <input
                id="settings-daily-xp"
                type="number"
                min={10}
                max={500}
                step={10}
                value={dailyXpGoal}
                onChange={(e) => setDailyXpGoal(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-sm"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                Strict Mode (Hearts / Lives)
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Track 5 hearts during drills and checkpoints, or switch off for
                unlimited Practice Mode.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {profile && profile.hearts < profile.maxHearts && (
                <button
                  type="button"
                  onClick={handleRefillHearts}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400"
                >
                  Refill Hearts ({profile.hearts}/{profile.maxHearts})
                </button>
              )}
              <button
                type="button"
                id="toggle-hearts-mode"
                onClick={() => setHeartsEnabled((v) => !v)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  heartsEnabled
                    ? "bg-[var(--accent-emerald)] text-white"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {heartsEnabled ? "Strict On" : "Unlimited Practice"}
              </button>
            </div>
          </div>
        </section>

        {/* AI & Voice Engine */}
        <section className="studio-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold tracking-tight flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--accent-emerald)]" />
              AI Provider &amp; Voice Engine (Gemini or OpenAI)
            </h2>
            {envInfo && (
              <span
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
                  envInfo.activeProvider === "fallback"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
                }`}
              >
                {envInfo.activeProvider === "gemini"
                  ? "Gemini Active"
                  : envInfo.activeProvider === "openai"
                    ? "OpenAI Active"
                    : "Fallback Mode (No Key Yet)"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-model"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Preferred AI Model
              </label>
              <select
                id="settings-model"
                value={preferredModel}
                onChange={(e) => setPreferredModel(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-mono"
              >
                <option value="gemini-4-hydrogen">
                  gemini-4-hydrogen (Google Gemini 4 — Fast Default, Free + Paid)
                </option>
                <option value="gemini-4-neon">
                  gemini-4-neon (Google Gemini 4 — Frontier Builder &amp; Coach, Paid)
                </option>
                <option value="gemini-4-carbon">
                  gemini-4-carbon (Google Gemini 4 — Deepest Reasoning Flagship, Paid)
                </option>
                <option value="gemini-3.8-flash">
                  gemini-3.8-flash (Google Gemini 3 — Previous-Gen Workhorse)
                </option>
                <option value="gemini-3.6-flash">
                  gemini-3.6-flash (Google Gemini 3 — Stable Fast Backup)
                </option>
                <option value="gemini-3.5-flash-lite">
                  gemini-3.5-flash-lite (Google Gemini 3 — Ultra-Fast High Capacity)
                </option>
                <option value="gpt-4o-mini">
                  gpt-4o-mini (OpenAI — Fast &amp; Low-Cost)
                </option>
                <option value="gpt-4o">
                  gpt-4o (OpenAI — Deep Executive Nuance)
                </option>
              </select>
              <p className="text-[11px] text-[var(--accent-emerald)] mt-1.5 leading-snug">
                Auto-failover active: on 503 high-demand spikes or timeouts, Techlingo
                automatically fails over across Gemini 4 Hydrogen → Neon → 3.8 Flash →
                3.6 Flash → 3.5 Flash-Lite.
              </p>
            </div>

            <div>
              <label
                htmlFor="settings-voice"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Spoken Audio Voice (OpenAI TTS / Web Speech)
              </label>
              <div className="flex gap-2">
                <select
                  id="settings-voice"
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm"
                >
                  {OPENAI_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      "Our architecture achieves fault tolerance through multi-AZ redundancy and idempotent write boundaries.",
                      { voice: ttsVoice }
                    )
                  }
                  className="btn-tactile px-3 py-2 rounded-xl studio-surface text-[var(--accent-emerald)]"
                  title="Preview voice"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-byok-gemini"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Optional Browser Gemini API Key
              </label>
              <input
                id="settings-byok-gemini"
                type="password"
                value={geminiByokKey}
                onChange={(e) => setGeminiByokKey(e.target.value)}
                placeholder={
                  envInfo?.hasServerGeminiKey
                    ? "Server GEMINI_API_KEY active"
                    : "AIza... (stored only in browser)"
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="settings-byok"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Optional Browser OpenAI API Key
              </label>
              <input
                id="settings-byok"
                type="password"
                value={openaiByokKey}
                onChange={(e) => setOpenaiByokKey(e.target.value)}
                placeholder={
                  envInfo?.hasServerOpenAiKey
                    ? "Server OPENAI_API_KEY active"
                    : "sk-... (optional, enables OpenAI TTS)"
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] font-mono text-sm"
              />
            </div>
          </div>

          <p className="text-[11px] text-[var(--text-muted)]">
            On Vercel, set <code>GEMINI_API_KEY</code> (from Google AI Studio) or{" "}
            <code>OPENAI_API_KEY</code> in Project Settings → Environment
            Variables. With Gemini, speech-to-text uses native Gemini audio
            transcription and speech playback uses crisp browser Web Speech voices.
          </p>
        </section>

        {/* Infrastructure & Security Status */}
        {envInfo && (
          <section className="studio-card rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-bold tracking-tight">
              Deployment &amp; Storage Status
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center gap-3">
                <Database className="w-4 h-4 text-[var(--accent-emerald)] shrink-0" />
                <div>
                  <span className="block font-bold">
                    {envInfo.isRemotePostgres
                      ? "Cloud PostgreSQL Connected"
                      : "Local Embedded PGlite Active"}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {envInfo.isRemotePostgres
                      ? "Backed by DATABASE_URL"
                      : "Set DATABASE_URL for Neon / Supabase"}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Shield className="w-4 h-4 text-[var(--accent-sky)] shrink-0" />
                  <div>
                    <span className="block font-bold">
                      {envInfo.passcodeEnabled
                        ? "Passcode Gate Active"
                        : "Local Dev Bypass"}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {envInfo.passcodeEnabled
                        ? "Protected via APP_PASSWORD"
                        : "Set APP_PASSWORD on Vercel"}
                    </span>
                  </div>
                </div>
                {envInfo.passcodeEnabled && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] font-semibold hover:text-rose-500"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Lock
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {savedNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {savedNotice}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            id="save-settings-btn"
            disabled={saving}
            className="btn-tactile inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold bg-[var(--accent-emerald)] text-white disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
