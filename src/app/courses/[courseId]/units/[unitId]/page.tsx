"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Headphones,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Stage1Player } from "@/components/Stage1Player";
import { Stage2Player } from "@/components/Stage2Player";
import { Stage3RoleplayPlayer } from "@/components/Stage3RoleplayPlayer";
import { PimsleurAudioPlayer } from "@/components/PimsleurAudioPlayer";
import { CheckpointPlayer } from "@/components/CheckpointPlayer";
import type {
  PimsleurData,
  Stage1Data,
  Stage2Data,
  Stage3Data,
} from "@/lib/types";
import { apiFetch } from "@/lib/client-audio";

type LessonMode = "stage1" | "stage2" | "stage3" | "pimsleur" | "checkpoint";

interface UnitDetail {
  id: number;
  courseId: number;
  orderIndex: number;
  title: string;
  summary: string;
  laymanHook: string;
  technicalGoal: string;
  sourceExcerpt: string;
  stage1Completed: boolean;
  stage2Completed: boolean;
  stage3Completed: boolean;
  checkpointPassed: boolean;
  masteryScore: number;
  stage1Data: Stage1Data | null;
  stage2Data: Stage2Data | null;
  stage3Data: Stage3Data | null;
  pimsleurData: PimsleurData | null;
}

interface CourseDetailResponse {
  course: {
    id: number;
    title: string;
    targetPersona: string;
    targetAudience: string;
  };
  units: UnitDetail[];
  lexicon: Array<{ id: number; unitId: number | null; term: string }>;
}

const MODE_TABS: Array<{
  key: LessonMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "stage1", label: "1. Layman", icon: BookOpen },
  { key: "stage2", label: "2. Precision", icon: Zap },
  { key: "stage3", label: "3. Dialogue", icon: MessageSquare },
  { key: "pimsleur", label: "Pimsleur", icon: Headphones },
  { key: "checkpoint", label: "Checkpoint", icon: ShieldCheck },
];

function UnitLessonContent() {
  const params = useParams<{ courseId: string; unitId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const courseId = Number(params.courseId);
  const unitId = Number(params.unitId);
  const initialMode = (searchParams.get("mode") as LessonMode) || "stage1";

  const [mode, setMode] = useState<LessonMode>(initialMode);
  const [course, setCourse] = useState<CourseDetailResponse["course"] | null>(
    null
  );
  const [unit, setUnit] = useState<UnitDetail | null>(null);
  const [unitTerms, setUnitTerms] = useState<string[]>([]);
  const [loadingCourse, setLoadingCourse] = useState(true);
  const [generatingStage, setGeneratingStage] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  const [completionBanner, setCompletionBanner] = useState<{
    xpEarned: number;
    unlockedNext: boolean;
    mode: LessonMode;
  } | null>(null);

  const loadCourseAndUnit = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/courses/${courseId}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load unit");
      const json = (await res.json()) as CourseDetailResponse;
      setCourse(json.course);
      const found = json.units.find((u) => u.id === unitId) || null;
      setUnit(found);
      const linked = json.lexicon
        .filter((l) => l.unitId === unitId)
        .map((l) => l.term);
      setUnitTerms(
        linked.length > 0 ? linked : json.lexicon.slice(0, 5).map((l) => l.term)
      );
    } catch (err) {
      setStageError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoadingCourse(false);
    }
  }, [courseId, unitId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadCourseAndUnit();
    })();
    return () => {
      active = false;
    };
  }, [loadCourseAndUnit]);

  const ensureStageLoaded = useCallback(
    async (targetMode: LessonMode, forceRegenerate = false) => {
      if (!unit || targetMode === "checkpoint") return;
      if (!forceRegenerate) {
        if (targetMode === "stage1" && unit.stage1Data) return;
        if (targetMode === "stage2" && unit.stage2Data) return;
        if (targetMode === "stage3" && unit.stage3Data) return;
        if (targetMode === "pimsleur" && unit.pimsleurData) return;
      }

      setGeneratingStage(true);
      setStageError(null);
      try {
        const res = await apiFetch(`/api/units/${unit.id}/stage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: targetMode, forceRegenerate }),
        });
        const json = (await res.json()) as { data?: unknown; error?: string };
        if (!res.ok || !json.data) {
          throw new Error(json.error || "Failed to generate lesson stage");
        }
        setUnit((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            ...(targetMode === "stage1"
              ? { stage1Data: json.data as Stage1Data }
              : {}),
            ...(targetMode === "stage2"
              ? { stage2Data: json.data as Stage2Data }
              : {}),
            ...(targetMode === "stage3"
              ? { stage3Data: json.data as Stage3Data }
              : {}),
            ...(targetMode === "pimsleur"
              ? { pimsleurData: json.data as PimsleurData }
              : {}),
          };
        });
      } catch (err) {
        setStageError(
          err instanceof Error ? err.message : "Could not load stage content"
        );
      } finally {
        setGeneratingStage(false);
      }
    },
    [unit]
  );

  useEffect(() => {
    if (!unit) return;
    const timer = setTimeout(() => {
      void ensureStageLoaded(mode);
    }, 0);
    return () => clearTimeout(timer);
  }, [unit?.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleModeSwitch = (next: LessonMode) => {
    setCompletionBanner(null);
    setMode(next);
    router.replace(`/courses/${courseId}/units/${unitId}?mode=${next}`);
  };

  const handleStageComplete = async (payload: {
    mode: LessonMode;
    accuracyScore?: number;
    terminologyScore?: number;
    fluencyScore?: number;
    passed?: boolean;
    heartsLost?: number;
  }) => {
    const res = await apiFetch(`/api/units/${unitId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      xpEarned?: number;
      unlockedNextUnitId?: number | null;
    };
    setCompletionBanner({
      xpEarned: json.xpEarned ?? 20,
      unlockedNext: Boolean(json.unlockedNextUnitId),
      mode: payload.mode,
    });
  };

  const nextRecommendedMode: Record<LessonMode, LessonMode | null> = {
    stage1: "stage2",
    stage2: "stage3",
    stage3: "checkpoint",
    pimsleur: "stage3",
    checkpoint: null,
  };

  return (
    <AppShell>
      <div className="space-y-6 max-w-4xl">
        {/* Back Breadcrumb & Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Fluency Path
            </Link>
            {unit && course && (
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  Unit {unit.orderIndex}: {unit.title}
                </h1>
                <p className="text-xs text-[var(--text-muted)]">
                  {course.title} · {course.targetPersona}
                </p>
              </div>
            )}
          </div>

          {unit && mode !== "checkpoint" && (
            <button
              type="button"
              disabled={generatingStage}
              onClick={() => ensureStageLoaded(mode, true)}
              className="btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold studio-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Regenerate fresh drills for this stage"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${generatingStage ? "animate-spin" : ""}`}
              />
              Refresh Drills
            </button>
          )}
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                id={`unit-tab-${tab.key}`}
                onClick={() => handleModeSwitch(tab.key)}
                className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                  active
                    ? "bg-[var(--accent-emerald)] text-white border-[var(--accent-emerald)]"
                    : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Completion Celebration Card */}
        {completionBanner && (
          <div className="studio-card rounded-2xl p-6 border-emerald-500/40 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  +{completionBanner.xpEarned} XP Earned!
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {completionBanner.unlockedNext
                    ? "Checkpoint passed — the next unit on your Fluency Path is now unlocked!"
                    : "Progress and lexicon spaced-repetition mastery updated."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {nextRecommendedMode[completionBanner.mode] && (
                <button
                  type="button"
                  onClick={() =>
                    handleModeSwitch(nextRecommendedMode[completionBanner.mode]!)
                  }
                  className="btn-tactile px-4 py-2.5 rounded-xl text-xs font-bold bg-[var(--accent-emerald)] text-white"
                >
                  Continue to Next Stage →
                </button>
              )}
              <Link
                href="/"
                className="btn-tactile px-4 py-2.5 rounded-xl text-xs font-semibold studio-surface"
              >
                Return to Path
              </Link>
            </div>
          </div>
        )}

        {/* Loading / Generation State */}
        {(loadingCourse || generatingStage) && !completionBanner && (
          <div className="studio-card rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-3">
            <Loader2 className="w-7 h-7 text-[var(--accent-emerald)] animate-spin" />
            <p className="text-sm font-semibold">
              {generatingStage
                ? "Crafting tailored exercises from your source chunks (cached in Postgres)..."
                : "Loading unit studio..."}
            </p>
          </div>
        )}

        {stageError && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500">
            {stageError}
          </div>
        )}

        {/* Active Stage Players */}
        {!loadingCourse && !generatingStage && !completionBanner && unit && course && (
          <>
            {mode === "stage1" && unit.stage1Data && (
              <Stage1Player
                data={unit.stage1Data}
                onComplete={(res) =>
                  handleStageComplete({
                    mode: "stage1",
                    accuracyScore: res.accuracyScore,
                    terminologyScore: res.accuracyScore,
                    fluencyScore: res.accuracyScore,
                    passed: res.passed,
                    heartsLost: res.heartsLost,
                  })
                }
              />
            )}

            {mode === "stage2" && unit.stage2Data && (
              <Stage2Player
                data={unit.stage2Data}
                targetPersona={course.targetPersona}
                targetAudience={course.targetAudience}
                onComplete={(res) =>
                  handleStageComplete({
                    mode: "stage2",
                    ...res,
                  })
                }
              />
            )}

            {mode === "stage3" && unit.stage3Data && (
              <Stage3RoleplayPlayer
                data={unit.stage3Data}
                onComplete={(res) =>
                  handleStageComplete({
                    mode: "stage3",
                    ...res,
                  })
                }
              />
            )}

            {mode === "pimsleur" && unit.pimsleurData && (
              <PimsleurAudioPlayer
                data={unit.pimsleurData}
                onComplete={() =>
                  handleStageComplete({
                    mode: "pimsleur",
                    accuracyScore: 90,
                    terminologyScore: 90,
                    fluencyScore: 92,
                    passed: true,
                  })
                }
              />
            )}

            {mode === "checkpoint" && (
              <CheckpointPlayer
                unitTitle={unit.title}
                technicalGoal={unit.technicalGoal}
                laymanHook={unit.laymanHook}
                sourceExcerpt={unit.sourceExcerpt}
                targetTerms={unitTerms}
                targetPersona={course.targetPersona}
                targetAudience={course.targetAudience}
                onComplete={(res) =>
                  handleStageComplete({
                    mode: "checkpoint",
                    ...res,
                  })
                }
              />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function UnitLessonPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="p-10 text-sm text-[var(--text-muted)]">
            Loading lesson studio...
          </div>
        </AppShell>
      }
    >
      <UnitLessonContent />
    </Suspense>
  );
}
