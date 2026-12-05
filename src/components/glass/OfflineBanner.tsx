"use client";

import { useState } from "react";
import { RotateCw, WifiOff } from "lucide-react";
import { useOffline } from "@/hooks/useOffline";
import { GlassButton } from "./GlassButton";

export interface OfflineBannerProps {
  isOffline?: boolean;
  message?: string;
  onRetry?: () => Promise<boolean> | void;
  className?: string;
}

export function OfflineBanner({
  isOffline: isOfflineOverride,
  message = "You are offline. Cached Pune Metro maps and saved routes remain accessible.",
  onRetry,
  className = "",
}: OfflineBannerProps) {
  const { isOffline: detectedOffline, checkConnectivity } = useOffline();
  const [checking, setChecking] = useState(false);

  const effectiveOffline = isOfflineOverride ?? detectedOffline;

  if (!effectiveOffline) {
    return null;
  }

  const handleRetry = async () => {
    setChecking(true);
    try {
      if (onRetry) {
        await onRetry();
      } else {
        await checkConnectivity();
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`liquid-glass-elevated flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-neutral-900/15 dark:border-white/15 px-4 py-3 text-[var(--ink-primary)] ${className}`.trim()}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-black/5 dark:bg-white/10 text-[var(--ink-primary)]"
        >
          <WifiOff className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-tight text-[var(--ink-primary)]">
            Offline mode
          </p>
          <p className="mt-0.5 text-[12px] font-medium leading-[1.4] text-[var(--ink-muted)]">
            {message}
          </p>
        </div>
      </div>

      <GlassButton
        variant="ghost"
        size="md"
        loading={checking}
        onClick={handleRetry}
        aria-label="Retry connection"
        leftIcon={
          <RotateCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        }
      >
        Retry
      </GlassButton>
    </div>
  );
}
