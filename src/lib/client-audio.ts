"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const BYOK_OPENAI_KEY = "techlingo_openai_key";
const BYOK_GEMINI_KEY = "techlingo_gemini_key";
const VOICE_STORAGE_KEY = "techlingo_tts_voice";

export function getSavedOpenAiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(BYOK_OPENAI_KEY) || "";
}

export function setSavedOpenAiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    window.localStorage.setItem(BYOK_OPENAI_KEY, trimmed);
  } else {
    window.localStorage.removeItem(BYOK_OPENAI_KEY);
  }
}

export function getSavedGeminiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(BYOK_GEMINI_KEY) || "";
}

export function setSavedGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    window.localStorage.setItem(BYOK_GEMINI_KEY, trimmed);
  } else {
    window.localStorage.removeItem(BYOK_GEMINI_KEY);
  }
}

export function getSavedVoice(): string {
  if (typeof window === "undefined") return "alloy";
  return window.localStorage.getItem(VOICE_STORAGE_KEY) || "alloy";
}

export function setSavedVoice(voice: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(VOICE_STORAGE_KEY, voice);
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  const geminiKey = getSavedGeminiKey();
  if (geminiKey && !headers.has("x-gemini-key")) {
    headers.set("x-gemini-key", geminiKey);
  }
  const openaiKey = getSavedOpenAiKey();
  if (openaiKey && !headers.has("x-openai-key")) {
    headers.set("x-openai-key", openaiKey);
  }
  return fetch(input, { ...init, headers });
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

export function stopSpeaking(): void {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.currentTime = 0;
    activeAudioEl = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakText(
  text: string,
  options?: { voice?: string; speed?: number; pitch?: number }
): Promise<"openai" | "browser" | "none"> {
  if (typeof window === "undefined" || !text.trim()) return "none";
  stopSpeaking();

  const voice = options?.voice || getSavedVoice();
  const speed = options?.speed ?? 1.0;

  try {
    const res = await apiFetch("/api/audio/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice, speed }),
    });

    if (res.ok && res.headers.get("content-type")?.includes("audio")) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      activeObjectUrl = url;

      await new Promise<void>((resolve, reject) => {
        const audio = new Audio(url);
        activeAudioEl = audio;
        audio.onended = () => {
          stopSpeaking();
          resolve();
        };
        audio.onerror = () => {
          stopSpeaking();
          reject(new Error("Audio playback error"));
        };
        audio.play().catch((err) => {
          stopSpeaking();
          reject(err);
        });
      });
      return "openai";
    }
  } catch {
    // Fall back to Web Speech API gracefully
  }

  if ("speechSynthesis" in window) {
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = speed;
      if (typeof options?.pitch === "number") {
        utterance.pitch = options.pitch;
      }
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
    return "browser";
  }

  return "none";
}

/**
 * Gentle synthesized audio cue for eyes-free Pimsleur sessions:
 * - "speak": soft rising two-note chime signaling your turn to speak aloud
 * - "compare": soft single resolving chime before the expert model plays
 * - "chapter": warm chord marking a new 5-minute Pimsleur chapter
 */
export function playCueTone(kind: "speak" | "compare" | "chapter"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number, vol = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === "speak") {
      playNote(523.25, 0, 0.16, 0.07); // C5
      playNote(659.25, 0.11, 0.22, 0.07); // E5
    } else if (kind === "compare") {
      playNote(440, 0, 0.18, 0.055); // A4
    } else {
      playNote(440, 0, 0.22, 0.06);
      playNote(554.37, 0.1, 0.24, 0.06);
      playNote(659.25, 0.2, 0.3, 0.06);
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore audio context restrictions silently
  }
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getBrowserSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useSpeechRecorder(onTranscript: (text: string) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const finalBufferRef = useRef<string>("");

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    stopSpeaking();
    finalBufferRef.current = "";

    const BrowserSR = getBrowserSpeechRecognition();
    if (BrowserSR) {
      try {
        const rec = new BrowserSR();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        rec.onresult = (event) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const phrase = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalBufferRef.current += `${phrase} `;
            } else {
              interim += phrase;
            }
          }
          onTranscript(`${finalBufferRef.current}${interim}`.trim());
        };
        rec.onerror = (evt) => {
          if (evt.error !== "aborted" && evt.error !== "no-speech") {
            setError(`Microphone error: ${evt.error || "unavailable"}`);
          }
          setIsRecording(false);
        };
        rec.onend = () => {
          setIsRecording(false);
        };
        recognitionRef.current = rec;
        rec.start();
        setIsRecording(true);
        return;
      } catch {
        // Fall through to MediaRecorder + Whisper STT
      }
    }

    // Fallback: record audio via MediaRecorder and transcribe via /api/audio/stt
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          if (blob.size < 500) return;
          setIsTranscribing(true);
          try {
            const fd = new FormData();
            fd.append("audio", new File([blob], "recording.webm", { type: "audio/webm" }));
            const res = await apiFetch("/api/audio/stt", {
              method: "POST",
              body: fd,
            });
            const data = (await res.json()) as { text?: string; error?: string };
            if (res.ok && data.text) {
              onTranscript(data.text);
            } else {
              setError(
                data.error ||
                  "Voice transcription needs an OpenAI API key in this browser. You can also type your answer."
              );
            }
          } catch {
            setError("Could not transcribe recording. Please type your response.");
          } finally {
            setIsTranscribing(false);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
      } catch {
        setError("Microphone permission denied. You can type your response instead.");
      }
    } else {
      setError("Speech recording is unavailable in this browser. Type your response below.");
    }
  }, [onTranscript]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    isRecording,
    isTranscribing,
    error,
    start,
    stop,
    toggle: () => (isRecording ? stop() : start()),
  };
}
