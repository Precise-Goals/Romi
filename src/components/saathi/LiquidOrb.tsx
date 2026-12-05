"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Mic } from "lucide-react";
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

  const isSpeaking = state === "speaking";
  const isListening = state === "listening";
  const isProcessing = state === "processing";
  const isEmergency = state === "emergency";

  const level = Math.min(1, Math.max(0, audioLevel));

  // 3 concentric rings with 3 different opacities/transparencies
  const rings = [
    {
      sizeClass: isLarge ? "h-56 w-56" : "h-16 w-16",
      baseScale: isSpeaking ? 1.08 + level * 0.22 : isListening ? 1.03 + level * 0.14 : 1,
      opacity: isSpeaking ? [0.12, 0.24, 0.12] : isListening ? [0.08, 0.16, 0.08] : [0.06, 0.12, 0.06],
      duration: isSpeaking ? 1.8 : isProcessing ? 2.4 : 3.2,
      delay: 0.3,
      bgClass: "bg-white/10 border border-white/20 dark:bg-white/10 dark:border-white/20",
    },
    {
      sizeClass: isLarge ? "h-44 w-44" : "h-14 w-14",
      baseScale: isSpeaking ? 1.06 + level * 0.16 : isListening ? 1.02 + level * 0.1 : 1,
      opacity: isSpeaking ? [0.22, 0.38, 0.22] : isListening ? [0.16, 0.28, 0.16] : [0.12, 0.2, 0.12],
      duration: isSpeaking ? 1.5 : isProcessing ? 2.0 : 2.8,
      delay: 0.15,
      bgClass: "bg-white/20 border border-white/35 dark:bg-white/20 dark:border-white/35",
    },
    {
      sizeClass: isLarge ? "h-32 w-32" : "h-11 w-11",
      baseScale: isSpeaking ? 1.04 + level * 0.12 : isListening ? 1.01 + level * 0.08 : 1,
      opacity: isSpeaking ? [0.35, 0.55, 0.35] : isListening ? [0.28, 0.44, 0.28] : [0.22, 0.34, 0.22],
      duration: isSpeaking ? 1.2 : isProcessing ? 1.6 : 2.4,
      delay: 0,
      bgClass: "bg-white/35 border border-white/55 dark:bg-white/35 dark:border-white/55",
    },
  ];

  const coreDim = isLarge ? "h-20 w-20" : "h-9 w-9";
  const iconDim = isLarge ? "h-8 w-8" : "h-4 w-4";

  const statusLabel = isListening
    ? "Listening"
    : isSpeaking
      ? "Speaking"
      : isProcessing
        ? "Thinking"
        : state === "connecting" || state === "unlocking"
          ? "Connecting"
          : isEmergency
            ? "SOS"
            : "Ready";

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center ${containerDim}`}
      aria-label={`Saathi voice orb (${state})`}
    >
      <div className="relative flex items-center justify-center">
        {rings.map((ring, idx) => (
          <motion.div
            key={idx}
            aria-hidden="true"
            animate={
              reducedMotion
                ? { scale: 1, opacity: ring.opacity[0] }
                : {
                    scale: [ring.baseScale * 0.96, ring.baseScale * 1.04, ring.baseScale * 0.96],
                    opacity: ring.opacity,
                  }
            }
            transition={{
              duration: ring.duration,
              repeat: Infinity,
              ease: "easeInOut",
              delay: ring.delay,
            }}
            className={`pointer-events-none absolute rounded-full backdrop-blur-md ${ring.sizeClass} ${ring.bgClass}`}
          />
        ))}

        {/* Center minimal black voice icon on crisp white core */}
        <motion.div
          animate={
            reducedMotion
              ? { scale: 1 }
              : {
                  scale: isSpeaking
                    ? 1.04 + level * 0.1
                    : isListening
                      ? 1.02 + level * 0.06
                      : 1,
                }
          }
          transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className={`relative z-10 flex items-center justify-center rounded-full bg-white shadow-[0_12px_36px_rgba(0,0,0,0.18)] ${coreDim}`}
        >
          <Mic className={`${iconDim} text-black`} strokeWidth={2} />
        </motion.div>
      </div>

      {isLarge && (
        <span className="relative z-10 mt-14 text-[11px] font-bold tracking-widest text-[var(--ink-primary)] uppercase tabular-nums">
          {statusLabel}
        </span>
      )}
    </div>
  );
}
