"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { GlassButton } from "./GlassButton";

export interface ErrorBannerProps {
  code: string;
  message: string;
  title?: string;
  requestId?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  className?: string;
}

export function ErrorBanner({
  code,
  message,
  title = "Something went wrong",
  requestId,
  onRetry,
  retryLabel = "Retry",
  retrying = false,
  className = "",
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`liquid-glass-elevated rounded-[var(--radius-card)] border border-neutral-900/20 dark:border-white/20 p-4 text-[var(--ink-primary)] ${className}`.trim()}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-black/5 dark:bg-white/10 text-[var(--ink-primary)]"
        >
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold leading-snug text-[var(--ink-primary)]">
              {title}
            </h3>
            <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-neutral-300 dark:border-neutral-700 bg-black/5 dark:bg-white/10 px-2.5 py-0.5 text-[12px] font-semibold tracking-wide text-[var(--ink-primary)] tabular-nums">
              {code}
            </span>
          </div>

          <p className="text-[14px] leading-[1.45] text-[var(--ink-primary)]">
            {message}
          </p>

          {requestId && (
            <p className="text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
              Ref: {requestId}
            </p>
          )}
        </div>
      </div>

      {onRetry && (
        <div className="mt-3.5 flex justify-end">
          <GlassButton
            variant="danger"
            size="md"
            loading={retrying}
            onClick={onRetry}
            leftIcon={
              <RotateCw
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            }
          >
            {retryLabel}
          </GlassButton>
        </div>
      )}
    </div>
  );
}
