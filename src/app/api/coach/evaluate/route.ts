import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { evaluateResponse, extractAiKeyOverrides } from "@/lib/ai";
import { getOrCreateProfile } from "@/lib/srs";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      context: string;
      laymanPrompt: string;
      userResponse: string;
      targetTerms: string[];
      sampleProAnswer: string;
      targetPersona?: string;
      targetAudience?: string;
    };

    if (!body.userResponse || body.userResponse.trim().length < 4) {
      return NextResponse.json(
        { error: "Please speak or type a full response before submitting." },
        { status: 400 }
      );
    }

    const evaluation = await evaluateResponse({
      context: body.context || "Professional technical communication",
      laymanPrompt: body.laymanPrompt || "",
      userResponse: body.userResponse.trim(),
      targetTerms: body.targetTerms || [],
      sampleProAnswer: body.sampleProAnswer || "",
      targetPersona: body.targetPersona || "Senior Technical Practitioner",
      targetAudience: body.targetAudience || "Engineering Peers & Leadership",
      apiKeyOverride: extractAiKeyOverrides(request),
      preferredModel: profile.preferredModel,
    });

    return NextResponse.json({ evaluation });
  } catch (error) {
    console.error("POST /api/coach/evaluate error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Evaluation failed" },
      { status: 500 }
    );
  }
}
