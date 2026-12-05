"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { VoiceEngineState } from "@/lib/ai/voice-session";

export interface LiquidOrbProps {
  state: VoiceEngineState;
  audioLevel?: number;
  size?: "sm" | "lg";
}

export function LiquidOrb({
  state,
  audioLevel = 0,
  size = "lg",
}: LiquidOrbProps) {
  const reducedMotion = useReducedMotion();
  const dim = size === "lg" ? "h-44 w-44" : "h-14 w-14";

  const activeScale = reducedMotion
    ? 1
    : state === "speaking"
      ? 1.06 + audioLevel * 0.14
      : state === "listening"
        ? 1.02 + audioLevel * 0.1
        : 1;

  const isEmergency = state === "emergency";
  const isError = state === "error";

  const ringColor = isEmergency
    ? "from-[#E53935]/70 via-[#FF7A00]/60 to-[#1B1464]/50"
    : isError
      ? "from-[#E53935]/40 via-[#52506A]/40 to-[#11101C]/40"
      : "from-[#FF7A00]/65 via-[#00A8CC]/55 to-[#7B2CBF]/65";

  return (
    <div
      className={`relative inline-flex items-center justify-center ${dim}`}
      aria-label={`Saathi voice orb (${state})`}
    >
      <motion.div
        animate={{ scale: activeScale }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className={`relative h-full w-full rounded-full bg-gradient-to-br ${ringColor} p-[2px] shadow-[0_16px_48px_-10px_rgba(27,20,100,0.45)]`}
      >
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[var(--glass-elevated)] backdrop-blur-2xl">
          <div
            aria-hidden="true"
            className="absolute inset-2 rounded-full bg-gradient-to-tr from-[var(--saffron)]/35 via-[var(--metro-aqua)]/25 to-[var(--metro-purple)]/35 blur-md"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-white/40"
          />
          <span className="relative z-10 text-xs font-semibold tracking-wide text-[var(--ink-primary)] uppercase tabular-nums">
            {state === "listening"
              ? "Listening"
              : state === "speaking"
                ? "Speaking"
                : state === "processing"
                  ? "Thinking"
                  : state === "connecting" || state === "unlocking"
                    ? "Connecting"
                    : state === "emergency"
                      ? "SOS"
                      : state === "error"
                        ? "Offline"
                        : "Saathi"}
          </span>
        </div>
      </motion.div>
    </div>
  );
}
