import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { extractAiKeyOverrides, generateRoleplayTurn } from "@/lib/ai";
import { getOrCreateProfile } from "@/lib/srs";
import type { RoleplayTurn } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      scenarioTitle: string;
      setting: string;
      yourRole: string;
      aiPartnerRole: string;
      objective: string;
      targetTerms: string[];
      proModelResponse: string;
      history: RoleplayTurn[];
      userMessage: string;
    };

    if (!body.userMessage || body.userMessage.trim().length < 4) {
      return NextResponse.json(
        { error: "Please say or type your response to continue the dialogue." },
        { status: 400 }
      );
    }

    const result = await generateRoleplayTurn({
      scenarioTitle: body.scenarioTitle,
      setting: body.setting,
      yourRole: body.yourRole,
      aiPartnerRole: body.aiPartnerRole,
      objective: body.objective,
      targetTerms: body.targetTerms || [],
      proModelResponse: body.proModelResponse || "",
      history: body.history || [],
      userMessage: body.userMessage.trim(),
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/coach/roleplay error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Roleplay turn failed" },
      { status: 500 }
    );
  }
}
