import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { lexiconTerms } from "@/db/schema";
import { recordPracticeAndAwardXp } from "@/lib/srs";

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function GET() {
  try {
    const db = await getDb();
    const terms = await db.select().from(lexiconTerms);

    if (terms.length < 4) {
      return NextResponse.json({ questions: [] });
    }

    const selected = shuffle(terms).slice(0, Math.min(12, terms.length));
    const questions = selected.map((target, idx) => {
      const distractors = shuffle(terms.filter((t) => t.id !== target.id))
        .slice(0, 3)
        .map((t) => t.term);
      const options = shuffle([target.term, ...distractors]);
      return {
        id: `lr-${target.id}-${idx}`,
        termId: target.id,
        laymanCue: target.laymanEquivalent,
        technicalHint: target.technicalDefinition,
        options,
        correctOption: target.term,
        proExample: target.proUsageExample,
      };
    });

    return NextResponse.json({ questions });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create lightning round" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const body = (await request.json()) as {
      correctCount: number;
      totalAnswered: number;
      heartsLost?: number;
    };

    const total = Math.max(1, body.totalAnswered || 1);
    const pct = Math.round((body.correctCount / total) * 100);
    const xpEarned = Math.min(80, Math.max(10, body.correctCount * 6));

    const profile = await recordPracticeAndAwardXp(db, {
      mode: "lightning",
      xpEarned,
      accuracyScore: pct,
      terminologyScore: pct,
      fluencyScore: pct,
      passed: pct >= 60,
      heartsDelta: body.heartsLost ? -Math.abs(body.heartsLost) : 0,
    });

    return NextResponse.json({ profile, xpEarned, accuracy: pct });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save lightning round" },
      { status: 500 }
    );
  }
}
