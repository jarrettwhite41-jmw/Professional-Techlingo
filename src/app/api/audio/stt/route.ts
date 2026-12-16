import { NextResponse } from "next/server";
import {
  extractAiKeyOverrides,
  resolveAiBackend,
  transcribeAudioWithGemini,
} from "@/lib/ai";

export async function POST(request: Request) {
  try {
    const backend = resolveAiBackend(extractAiKeyOverrides(request));
    if (!backend) {
      return NextResponse.json(
        {
          fallback: "web_speech",
          error:
            "No Gemini or OpenAI API key configured; use browser speech recognition or type your answer.",
        },
        { status: 200 }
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

    if (backend.provider === "gemini") {
      const buffer = Buffer.from(await audio.arrayBuffer());
      const text = await transcribeAudioWithGemini(
        buffer,
        audio.type || "audio/webm",
        backend.apiKey
      );
      return NextResponse.json({ text, provider: "gemini" });
    }

    const transcription = await backend.client.audio.transcriptions.create({
      file: audio,
      model: "whisper-1",
      language: "en",
    });

    return NextResponse.json({ text: transcription.text, provider: "openai" });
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
