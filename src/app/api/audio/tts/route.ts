import { NextResponse } from "next/server";
import { getOpenAiClient } from "@/lib/ai";

const ALLOWED_VOICES = new Set([
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "onyx",
  "nova",
  "sage",
  "shimmer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      text: string;
      voice?: string;
      speed?: number;
    };

    const text = (body.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    const client = getOpenAiClient(request.headers.get("x-openai-key"));
    if (!client) {
      return NextResponse.json(
        { fallback: "web_speech", reason: "No OpenAI API key configured" },
        { status: 200 }
      );
    }

    const voice =
      body.voice && ALLOWED_VOICES.has(body.voice) ? body.voice : "alloy";
    const speed =
      typeof body.speed === "number"
        ? Math.max(0.75, Math.min(1.3, body.speed))
        : 1.0;

    const audioRes = await client.audio.speech.create({
      model: "tts-1",
      voice: voice as "alloy",
      input: text.slice(0, 1200),
      speed,
    });

    const buffer = Buffer.from(await audioRes.arrayBuffer());
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("POST /api/audio/tts error:", error);
    return NextResponse.json(
      {
        fallback: "web_speech",
        error: error instanceof Error ? error.message : "TTS failed",
      },
      { status: 501 }
    );
  }
}
