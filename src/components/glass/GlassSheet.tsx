"use client";

import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";
import { GlassButton } from "./GlassButton";

export type GlassSheetSnap = "peek" | "half" | "full" | "auto";

export interface GlassSheetProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  description?: string;
  snap?: GlassSheetSnap;
  showHandle?: boolean;
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
}

const SNAP_CLASSES: Record<GlassSheetSnap, string> = {
  auto: "max-h-[88dvh]",
  peek: "min-h-[26dvh] max-h-[36dvh]",
  half: "min-h-[48dvh] max-h-[60dvh]",
  full: "min-h-[84dvh] max-h-[94dvh]",
};

export function GlassSheet({
  open,
  onClose,
  title,
  description,
  snap = "auto",
  showHandle = true,
  dismissible = true,
  className = "",
  children,
}: GlassSheetProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open || !dismissible || !onClose) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, dismissible, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        aria-hidden="true"
        onClick={dismissible ? onClose : undefined}
        className="fixed inset-0 bg-[#0A0914]/45 backdrop-blur-xs transition-opacity duration-200"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        className={`relative z-10 flex w-full max-w-lg flex-col overflow-hidden liquid-glass-elevated rounded-t-[var(--radius-sheet)] sm:rounded-[var(--radius-sheet)] pb-safe-dock animate-romi-fade-up ${SNAP_CLASSES[snap]} ${className}`.trim()}
      >
        {showHandle && (
          <div
            aria-hidden="true"
            className="flex w-full justify-center pt-3 pb-1"
          >
            <span className="h-1 w-10 rounded-[var(--radius-pill)] bg-[var(--ink-muted)]/35" />
          </div>
        )}

        {(title || (dismissible && onClose)) && (
          <header className="flex items-start justify-between gap-3 px-5 pt-3 pb-2">
            <div className="min-w-0 flex-1">
              {title && (
                <h2
                  id={titleId}
                  className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]"
                >
                  {title}
                </h2>
              )}
              {description && (
                <p
                  id={descriptionId}
                  className="mt-1 text-[13px] leading-[1.4] text-[var(--ink-muted)]"
                >
                  {description}
                </p>
              )}
            </div>
            {dismissible && onClose && (
              <GlassButton
                variant="ghost"
                size="icon"
                rounded="pill"
                onClick={onClose}
                aria-label="Close sheet"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </GlassButton>
            )}
          </header>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-3">{children}</div>
      </section>
    </div>
  );
}
