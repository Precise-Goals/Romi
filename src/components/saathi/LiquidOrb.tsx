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
    ? "from-neutral-950 via-neutral-700 to-neutral-900 dark:from-white dark:via-neutral-400 dark:to-neutral-100"
    : isError
      ? "from-neutral-600 via-neutral-400 to-neutral-700"
      : "from-neutral-900 via-neutral-400 to-neutral-900 dark:from-neutral-100 dark:via-neutral-500 dark:to-neutral-200";

  return (
    <div
      className={`relative inline-flex items-center justify-center ${dim}`}
      aria-label={`Saathi voice orb (${state})`}
    >
      <motion.div
        animate={{ scale: activeScale }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className={`relative h-full w-full rounded-full bg-gradient-to-br ${ringColor} p-[2px] shadow-[0_16px_48px_-10px_rgba(0,0,0,0.18)] dark:shadow-[0_16px_48px_-10px_rgba(255,255,255,0.08)]`}
      >
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-900 backdrop-blur-2xl">
          <div
            aria-hidden="true"
            className="absolute inset-2 rounded-full bg-gradient-to-tr from-neutral-200/50 via-neutral-300/30 to-neutral-200/50 dark:from-neutral-800/50 dark:via-neutral-700/30 dark:to-neutral-800/50 blur-md"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-neutral-300/60 dark:border-neutral-700/60"
          />
          <span className="relative z-10 text-xs font-semibold tracking-wider text-neutral-900 dark:text-neutral-100 uppercase tabular-nums">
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
