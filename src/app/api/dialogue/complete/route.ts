import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { recordPracticeAndAwardXp } from "@/lib/srs";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const body = (await request.json()) as {
      courseId?: number | null;
      mode?: string;
      turnsCount?: number;
      accuracyScore: number;
      terminologyScore: number;
      fluencyScore: number;
    };

    const turns = Math.max(1, body.turnsCount ?? 1);
    const overall = Math.round(
      ((body.accuracyScore || 75) +
        (body.terminologyScore || 75) +
        (body.fluencyScore || 75)) /
        3
    );
    const xpEarned = Math.min(90, Math.max(20, turns * 12 + (overall >= 80 ? 15 : 0)));

    const profile = await recordPracticeAndAwardXp(db, {
      courseId: body.courseId ?? null,
      unitId: null,
      mode: body.mode || "dialogue",
      xpEarned,
      accuracyScore: Math.round(body.accuracyScore || 75),
      terminologyScore: Math.round(body.terminologyScore || 75),
      fluencyScore: Math.round(body.fluencyScore || 75),
      passed: overall >= 65,
    });

    return NextResponse.json({ profile, xpEarned, overall });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save session" },
      { status: 500 }
    );
  }
}
