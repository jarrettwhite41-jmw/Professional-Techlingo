"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Compass,
  Flame,
  Headphones,
  Heart,
  Infinity as InfinityIcon,
  Library,
  MessageSquare,
  Moon,
  PlusCircle,
  Repeat,
  Settings,
  Sun,
  Zap,
} from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribeTheme(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}

function getThemeSnapshot(): boolean {
  return document.documentElement.classList.contains("dark");
}

function getThemeServerSnapshot(): boolean {
  return false;
}

export interface ProfileSummary {
  displayName: string;
  xp: number;
  dailyXp: number;
  dailyXpGoal: number;
  streakDays: number;
  hearts: number;
  maxHearts: number;
  heartsEnabled: boolean;
  ttsVoice: string;
  preferredModel: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Learn", icon: Compass, id: "nav-learn", mobile: true },
  { href: "/dialogue", label: "Dialogue Lab", icon: MessageSquare, id: "nav-dialogue", mobile: true },
  { href: "/pimsleur", label: "Pimsleur Audio", icon: Headphones, id: "nav-pimsleur", mobile: true },
  { href: "/review", label: "Review & Blitz", icon: Repeat, id: "nav-review", mobile: true },
  { href: "/lexicon", label: "Lexicon", icon: Library, id: "nav-lexicon", mobile: false },
  { href: "/courses/new", label: "New Course", icon: PlusCircle, id: "nav-new-course", mobile: true },
  { href: "/settings", label: "Settings", icon: Settings, id: "nav-settings", mobile: false },
];

export function AppShell({
  children,
  profile,
  dueReviews = 0,
}: {
  children: React.ReactNode;
  profile?: ProfileSummary | null;
  dueReviews?: number;
}) {
  const pathname = usePathname();
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getThemeServerSnapshot
  );

  const toggleTheme = () => {
    const next = !isDark;
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("techlingo_theme", next ? "dark" : "light");
  };

  const dailyPct = profile
    ? Math.min(100, Math.round((profile.dailyXp / Math.max(1, profile.dailyXpGoal)) * 100))
    : 0;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Left Rail */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] z-30">
        <div className="px-6 py-5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-800 flex items-center justify-center border border-teal-500/30">
              <div className="flex items-end gap-[2.5px] h-4">
                <span className="w-[2.5px] h-2 bg-emerald-400 rounded-full" />
                <span className="w-[2.5px] h-4 bg-teal-400 rounded-full" />
                <span className="w-[2.5px] h-3 bg-emerald-400 rounded-full" />
                <span className="w-[2.5px] h-2 bg-amber-400 rounded-full" />
              </div>
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight leading-none">
                Techlingo
              </span>
              <span className="block text-[11px] font-medium text-[var(--text-muted)] mt-0.5">
                Pro Fluency Studio
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            id="theme-toggle-desktop"
            aria-label="Toggle color theme"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/" || pathname.startsWith("/courses/") && pathname !== "/courses/new"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                id={item.id}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? "bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.href === "/review" && dueReviews > 0 && (
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {dueReviews}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Daily Goal Progress Widget */}
        {profile && (
          <div className="p-4 m-3 rounded-xl studio-surface">
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className="text-[var(--text-secondary)]">Daily Goal</span>
              <span className="font-mono text-[var(--accent-emerald)]">
                {profile.dailyXp} / {profile.dailyXpGoal} XP
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-emerald)] transition-all duration-500"
                style={{ width: `${dailyPct}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span className="flex items-center gap-1 font-medium">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                {profile.streakDays}d streak
              </span>
              <span className="flex items-center gap-1 font-mono">
                <Zap className="w-3.5 h-3.5 text-teal-500" />
                {profile.xp} XP
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen pb-20 md:pb-8">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-20 backdrop-blur-md bg-[var(--bg-canvas)]/88 border-b border-[var(--border-hairline)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 md:hidden">
              <BookOpen className="w-4 h-4 text-[var(--accent-emerald)]" />
              <span className="font-bold text-sm tracking-tight">Techlingo</span>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
              <span>Layman Intuition</span>
              <span>→</span>
              <span>Technical Precision</span>
              <span>→</span>
              <span className="text-[var(--text-primary)] font-semibold">
                Professional Dialogue
              </span>
            </div>

            {profile && (
              <div className="flex items-center gap-2 sm:gap-3">
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-semibold"
                  title="Active learning streak"
                >
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span className="font-mono">{profile.streakDays}</span>
                </div>

                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-semibold"
                  title="Total Experience Points"
                >
                  <Zap className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                  <span className="font-mono">{profile.xp}</span>
                </div>

                <Link
                  href="/settings"
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-semibold hover:border-[var(--border-strong)] transition-colors"
                  title={
                    profile.heartsEnabled
                      ? "Strict Mode Hearts (click to manage)"
                      : "Unlimited Practice Mode"
                  }
                >
                  {profile.heartsEnabled ? (
                    <>
                      <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                      <span className="font-mono">
                        {profile.hearts}/{profile.maxHearts}
                      </span>
                    </>
                  ) : (
                    <>
                      <InfinityIcon className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
                      <span className="hidden sm:inline text-[var(--text-secondary)]">
                        Practice
                      </span>
                    </>
                  )}
                </Link>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="md:hidden p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] px-2 py-1.5 flex items-center justify-around">
        {NAV_ITEMS.filter((item) => item.mobile).map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/" || (pathname.startsWith("/courses/") && pathname !== "/courses/new")
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg text-[10px] font-semibold transition-colors relative ${
                active ? "text-[var(--accent-emerald)]" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label.split(" ")[0]}</span>
              {item.href === "/review" && dueReviews > 0 && (
                <span className="absolute top-0.5 right-1 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
