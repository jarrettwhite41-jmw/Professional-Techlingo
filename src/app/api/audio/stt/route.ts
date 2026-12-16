import { NextResponse } from "next/server";
import { getOpenAiClient } from "@/lib/ai";

export async function POST(request: Request) {
  try {
    const client = getOpenAiClient(request.headers.get("x-openai-key"));
    if (!client) {
      return NextResponse.json(
        {
          fallback: "web_speech",
          error: "OpenAI API key not configured; use browser speech recognition.",
        },
        { status: 501 }
      );
    }

    const formData = await request.formData();
    const audio = formData.get("audio");
    if (!(audio instanceof File)) {
      return NextResponse.json(
        { error: "Audio file is required" },
        { status: 400 }
      );
    }

    const transcription = await client.audio.transcriptions.create({
      file: audio,
      model: "whisper-1",
      language: "en",
    });

    return NextResponse.json({ text: transcription.text });
  } catch (error) {
    console.error("POST /api/audio/stt error:", error);
    return NextResponse.json(
      {
        fallback: "web_speech",
        error: error instanceof Error ? error.message : "Transcription failed",
      },
      { status: 500 }
    );
  }
}
