"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, PhoneOff, RotateCcw, ShieldAlert, VolumeX } from "lucide-react";
import { GlassButton, GlassSurface } from "@/components/glass";
import { LiquidOrb } from "@/components/saathi/LiquidOrb";
import type { SaathiPromptContext } from "@/lib/ai/prompt";
import {
  SaathiVoiceSession,
  type VoiceEngineState,
  type VoiceProviderMode,
  type VoiceTranscriptItem,
} from "@/lib/ai/voice-session";
import { getFirebaseAuth } from "@/lib/firebase/client";

export interface VoiceCallSheetProps {
  open: boolean;
  onClose: () => void;
  context: SaathiPromptContext;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/[*_`~#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function VoiceCallSheet({ open, onClose, context }: VoiceCallSheetProps) {
  const router = useRouter();
  const sessionRef = useRef<SaathiVoiceSession | null>(null);
  const [state, setState] = useState<VoiceEngineState>("idle");
  const [provider, setProvider] = useState<VoiceProviderMode>("sarvam-turn");
  const [audioLevel, setAudioLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [transcripts, setTranscripts] = useState<VoiceTranscriptItem[]>([]);

  const startCall = useCallback(async () => {
    sessionRef.current?.stop();

    const session = new SaathiVoiceSession({
      context,
      getAuthToken: async () => {
        try {
          const auth = getFirebaseAuth();
          return auth.currentUser ? await auth.currentUser.getIdToken() : null;
        } catch {
          return null;
        }
      },
      callbacks: {
        onStateChange: setState,
        onProviderChange: setProvider,
        onAudioLevel: setAudioLevel,
        onTranscript: (item) =>
          setTranscripts((prev) => [...prev.slice(-14), item]),
        onEmergency: () => {
          sessionRef.current?.stop();
          onClose();
          router.push("/safety");
        },
        onError: () => {
          // Recover silently without rendering ErrorBanner or Offline UI
        },
      },
    });
    sessionRef.current = session;
    await session.start();
  }, [context, onClose, router]);

  useEffect(() => {
    if (!open) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      return;
    }

    const timer = window.setTimeout(() => {
      void startCall();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, [open, startCall]);

  if (!open) return null;

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sessionRef.current?.setMuted(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saathi live voice call"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[var(--bg-canvas)]/92 p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] backdrop-blur-3xl"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Saathi Voice Call
          </p>
          <p className="text-[13px] font-medium text-[var(--ink-primary)]">
            {provider === "gemini-live"
              ? "Gemini Live (Full-Duplex)"
              : "Sarvam Voice (Indic Failover)"}
          </p>
        </div>

        <GlassButton
          variant="ghost"
          size="md"
          onClick={() => {
            sessionRef.current?.stop();
            onClose();
            router.push("/safety");
          }}
          className="min-h-[44px] border-[var(--danger)]/40 text-[var(--danger)]"
        >
          <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
          SOS
        </GlassButton>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
        <LiquidOrb state={state} audioLevel={audioLevel} size="lg" />

        <p className="max-w-xs text-center text-[14px] text-[var(--ink-muted)]">
          {state === "speaking"
            ? "Speak anytime to interrupt Saathi."
            : state === "listening"
              ? "Speak naturally in English, Hindi, or Marathi."
              : state === "processing"
                ? "Saathi is processing..."
                : "Establishing low-latency audio channel..."}
        </p>

        {transcripts.length > 0 && (
          <GlassSurface
            variant="surface"
            className="max-h-40 w-full max-w-md space-y-2 overflow-y-auto p-3.5"
          >
            {transcripts.slice(-4).map((t) => (
              <div key={t.id} className="text-[13px] leading-snug">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {t.role === "user" ? "You: " : "Saathi: "}
                </span>
                <span className="text-[var(--ink-muted)]">{stripMarkdown(t.text)}</span>
              </div>
            ))}
          </GlassSurface>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-md items-center justify-center gap-4">
        <GlassButton
          variant="ghost"
          onClick={toggleMute}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          className="h-14 w-14 rounded-full p-0"
        >
          {muted ? (
            <MicOff className="h-5 w-5 text-[var(--danger)]" />
          ) : (
            <Mic className="h-5 w-5" />
          )}
        </GlassButton>

        {state === "speaking" && (
          <GlassButton
            variant="ghost"
            onClick={() => sessionRef.current?.stopPlayback()}
            aria-label="Interrupt Saathi"
            className="h-14 w-14 rounded-full p-0"
          >
            <VolumeX className="h-5 w-5" />
          </GlassButton>
        )}

        {state === "error" && (
          <GlassButton
            variant="ghost"
            onClick={() => void startCall()}
            aria-label="Retry call"
            className="h-14 w-14 rounded-full p-0"
          >
            <RotateCcw className="h-5 w-5" />
          </GlassButton>
        )}

        <GlassButton
          variant="danger"
          onClick={() => {
            sessionRef.current?.stop();
            onClose();
          }}
          aria-label="End voice call"
          className="h-14 w-20 rounded-full p-0"
        >
          <PhoneOff className="h-5 w-5" />
        </GlassButton>
      </div>
    </div>
  );
}
