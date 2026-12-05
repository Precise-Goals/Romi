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
  const isLarge = size === "lg";
  const containerDim = isLarge ? "h-64 w-64" : "h-16 w-16";
  const orbDim = isLarge ? "h-40 w-40" : "h-12 w-12";

  const isSpeaking = state === "speaking";
  const isListening = state === "listening";
  const isProcessing = state === "processing";
  const isEmergency = state === "emergency";
  const isError = state === "error";

  // Dynamic scale response to microphone/audio volume
  const primaryScale = reducedMotion
    ? 1
    : isSpeaking
      ? 1.05 + audioLevel * 0.18
      : isListening
        ? 1.02 + audioLevel * 0.12
        : isProcessing
          ? 1.04
          : 1;

  // Multi-ring elemental waves for talkative live experience
  const wave1Scale = reducedMotion ? 1 : isSpeaking ? 1.35 + audioLevel * 0.45 : isListening ? 1.15 + audioLevel * 0.25 : 1;
  const wave2Scale = reducedMotion ? 1 : isSpeaking ? 1.6 + audioLevel * 0.6 : isListening ? 1.25 + audioLevel * 0.35 : 1;

  return (
    <div
      className={`relative inline-flex items-center justify-center ${containerDim}`}
      aria-label={`Saathi voice orb (${state})`}
    >
      {/* Outer Elemental Wave 2 (Aura expansion) */}
      {!reducedMotion && isLarge && (isSpeaking || isListening || isProcessing) && (
        <motion.div
          animate={{
            scale: [wave2Scale * 0.95, wave2Scale * 1.08, wave2Scale * 0.95],
            opacity: isSpeaking ? [0.15, 0.35, 0.15] : isListening ? [0.08, 0.2, 0.08] : [0.05, 0.12, 0.05],
            rotate: [0, 180, 360],
          }}
          transition={{
            duration: isSpeaking ? 2.2 : isProcessing ? 3.5 : 4.5,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="pointer-events-none absolute h-52 w-52 rounded-full border border-neutral-900/15 dark:border-white/15 bg-gradient-to-tr from-neutral-500/10 via-neutral-400/5 to-transparent blur-md"
        />
      )}

      {/* Mid Elemental Wave 1 (Pulsing halo) */}
      {!reducedMotion && isLarge && (
        <motion.div
          animate={{
            scale: [wave1Scale * 0.98, wave1Scale * 1.06, wave1Scale * 0.98],
            opacity: isSpeaking ? [0.25, 0.55, 0.25] : isListening ? [0.15, 0.35, 0.15] : [0.1, 0.2, 0.1],
            rotate: [360, 180, 0],
          }}
          transition={{
            duration: isSpeaking ? 1.8 : 3,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="pointer-events-none absolute h-46 w-46 rounded-full border border-neutral-900/25 dark:border-white/25 bg-neutral-900/5 dark:bg-white/5 blur-sm"
        />
      )}

      {/* Core Animated Orb */}
      <motion.div
        animate={{ scale: primaryScale }}
        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
        className={`relative ${orbDim} rounded-full p-[2px] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.3)] dark:shadow-[0_20px_50px_-10px_rgba(255,255,255,0.12)]`}
        style={{
          background: isEmergency
            ? "linear-gradient(135deg, #000 0%, #737373 50%, #000 100%)"
            : isError
              ? "linear-gradient(135deg, #525252 0%, #a3a3a3 50%, #525252 100%)"
              : "linear-gradient(135deg, #171717 0%, #737373 50%, #171717 100%)",
        }}
      >
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-950 backdrop-blur-2xl">
          {/* Inner ambient fluid swirl */}
          {!reducedMotion && (
            <motion.div
              animate={{
                rotate: [0, 360],
                scale: isSpeaking ? [1, 1.15, 1] : [1, 1.05, 1],
              }}
              transition={{
                rotate: { duration: 8, repeat: Infinity, ease: "linear" },
                scale: { duration: 2, repeat: Infinity, ease: "easeInOut" },
              }}
              aria-hidden="true"
              className="absolute inset-1 rounded-full bg-gradient-to-tr from-neutral-300/40 via-neutral-200/20 to-neutral-300/40 dark:from-neutral-800/60 dark:via-neutral-700/30 dark:to-neutral-800/60 blur-md pointer-events-none"
            />
          )}

          {/* Live Soundwave Frequency Bars when speaking or listening */}
          {isLarge && (
            <div className="relative z-10 flex items-center justify-center gap-1 mb-1.5 h-6">
              {[0.3, 0.6, 1, 0.7, 0.4].map((multiplier, idx) => {
                const dynamicHeight = isSpeaking
                  ? Math.max(4, 24 * multiplier * (0.3 + audioLevel * 0.7))
                  : isListening
                    ? Math.max(3, 14 * multiplier * (0.2 + audioLevel * 0.8))
                    : isProcessing
                      ? 6 + Math.sin(idx + Date.now() / 200) * 4
                      : 3;

                return (
                  <motion.span
                    key={idx}
                    animate={{ height: dynamicHeight }}
                    transition={{ duration: 0.1, ease: "easeOut" }}
                    className="w-[3px] rounded-full bg-neutral-900 dark:bg-neutral-100"
                  />
                );
              })}
            </div>
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-neutral-900/10 dark:border-white/10"
          />

          <span className="relative z-10 text-[11px] font-bold tracking-widest text-neutral-900 dark:text-neutral-100 uppercase tabular-nums">
            {isListening
              ? "Listening"
              : isSpeaking
                ? "Speaking"
                : isProcessing
                  ? "Thinking"
                  : state === "connecting" || state === "unlocking"
                    ? "Connecting"
                    : isEmergency
                      ? "SOS"
                      : isError
                        ? "Offline"
                        : "Saathi"}
          </span>
        </div>
      </motion.div>
    </div>
  );
}
