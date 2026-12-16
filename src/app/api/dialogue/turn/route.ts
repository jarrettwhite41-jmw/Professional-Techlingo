import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { extractAiKeyOverrides } from "@/lib/ai";
import {
  processDialogueTurn,
  type ActiveDialogueBrief,
  type DialoguePressure,
} from "@/lib/dialogue";
import { getOrCreateProfile } from "@/lib/srs";
import type { RoleplayTurn } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      brief: ActiveDialogueBrief;
      pressure: DialoguePressure;
      history: RoleplayTurn[];
      userMessage: string;
    };

    if (!body.userMessage || body.userMessage.trim().length < 3) {
      return NextResponse.json(
        { error: "Please speak or type your response." },
        { status: 400 }
      );
    }

    const result = await processDialogueTurn({
      brief: body.brief,
      pressure: body.pressure || "realistic",
      history: body.history || [],
      userMessage: body.userMessage.trim(),
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/dialogue/turn error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Dialogue turn processing failed",
      },
      { status: 500 }
    );
  }
}
