"use client";

import { Loader2, Mic, MicOff, Send } from "lucide-react";
import { useSpeechRecorder } from "@/lib/client-audio";

export function SpeakOrTypeInput({
  value,
  onChange,
  onSubmit,
  placeholder = "Tap the mic and speak your upgraded professional answer aloud, or type it here...",
  submitLabel = "Evaluate Phrasing",
  isSubmitting = false,
  disabled = false,
  inputId = "spoken-response-input",
}: {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  disabled?: boolean;
  inputId?: string;
}) {
  const recorder = useSpeechRecorder((transcript) => {
    onChange(transcript);
  });

  return (
    <div className="space-y-3">
      <div className="studio-surface rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            id={`${inputId}-mic`}
            onClick={recorder.toggle}
            disabled={disabled || isSubmitting || recorder.isTranscribing}
            className={`btn-tactile inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
              recorder.isRecording
                ? "bg-rose-600 text-white"
                : "bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-emerald)]"
            }`}
          >
            {recorder.isTranscribing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Transcribing...
              </>
            ) : recorder.isRecording ? (
              <>
                <MicOff className="w-4 h-4" /> Stop Recording
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-[var(--accent-emerald)]" /> Speak
                Aloud
              </>
            )}
          </button>

          {recorder.isRecording && (
            <div className="flex items-center gap-1 h-6 px-2" aria-live="polite">
              <span className="w-1 h-4 rounded-full bg-rose-500 animate-wave-1" />
              <span className="w-1 h-5 rounded-full bg-rose-500 animate-wave-2" />
              <span className="w-1 h-3 rounded-full bg-rose-500 animate-wave-3" />
              <span className="w-1 h-5 rounded-full bg-rose-500 animate-wave-4" />
              <span className="w-1 h-4 rounded-full bg-rose-500 animate-wave-5" />
              <span className="ml-2 text-xs font-medium text-rose-500">
                Listening...
              </span>
            </div>
          )}
        </div>

        <textarea
          id={inputId}
          rows={3}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled || isSubmitting}
          placeholder={placeholder}
          className="w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus:border-[var(--accent-emerald)] focus:outline-none rounded-xl p-3 text-sm leading-relaxed resize-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />

        {recorder.error && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {recorder.error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            Tip: Speak naturally as if in a live review — you can edit before submitting.
          </span>
          <button
            type="button"
            id={`${inputId}-submit`}
            onClick={onSubmit}
            disabled={disabled || isSubmitting || value.trim().length < 4}
            className="btn-tactile inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[var(--accent-emerald)] text-white disabled:opacity-45 hover:opacity-95"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Coaching...
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" /> {submitLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
