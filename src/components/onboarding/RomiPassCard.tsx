"use client";

import { CheckCircle2, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { GlassButton, GlassSurface } from "@/components/glass";

export interface RomiPassCardProps {
  romiId: string;
  fullName: string;
  designation: string;
  city?: string;
  verifiedTravellerBadge?: boolean;
  panMasked?: string;
  onMeetSaathi: () => void;
  navigating?: boolean;
}

export function RomiPassCard({
  romiId,
  fullName,
  designation,
  city = "Pune",
  verifiedTravellerBadge = false,
  panMasked,
  onMeetSaathi,
  navigating = false,
}: RomiPassCardProps) {
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-white/25 bg-[var(--indigo)] p-5 text-[#F4F4FA] shadow-[0_18px_40px_-10px_rgba(27,20,100,0.5)]">
        {/* Subtle reduced-motion-safe celebration shimmer */}
        <div
          aria-hidden="true"
          data-motion="orb-pulse"
          className="pointer-events-none -right-10 -top-10 absolute h-36 w-36 rounded-full bg-[var(--saffron)]/30 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none -bottom-12 -left-10 absolute h-36 w-36 rounded-full bg-[var(--metro-aqua)]/25 blur-2xl"
        />

        <div className="relative z-10 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FED7AA]">
                Romi Pune Passenger Pass
              </p>
              <p className="mt-1 text-[20px] font-extrabold tracking-tight tabular-nums text-white">
                {romiId}
              </p>
            </div>

            {verifiedTravellerBadge ? (
              <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--ok)]/25 px-3 py-1 text-[12px] font-semibold text-[#BBF7D0]">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                Verified Traveller
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-white/12 px-3 py-1 text-[12px] font-medium text-white/90">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Active Pass
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-[13px]">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/65">
                Passenger
              </p>
              <p className="mt-0.5 truncate font-semibold text-white">
                {fullName}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/65">
                Profile
              </p>
              <p className="mt-0.5 truncate font-semibold text-white">
                {designation}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-white/85">
              <MapPin
                className="h-3.5 w-3.5 shrink-0 text-[var(--saffron)]"
                strokeWidth={1.75}
              />
              <span className="truncate">{city}, Maharashtra</span>
            </div>
            {panMasked && (
              <div className="text-right text-[12px] font-medium text-white/80 tabular-nums">
                KYC {panMasked}
              </div>
            )}
          </div>
        </div>
      </div>

      <GlassSurface variant="surface" className="p-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--saffron)]/18 text-[#9A3412] dark:text-[#FED7AA]"
          >
            <Sparkles className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="space-y-1">
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Saathi is ready for your Pune commute
            </h2>
            <p className="text-[13px] leading-[1.45] text-[var(--ink-muted)]">
              Ask for live Pune Metro Purple &amp; Aqua line routes, station
              crowd scores, or activate SOS safety sharing anytime.
            </p>
          </div>
        </div>
      </GlassSurface>

      <GlassButton
        variant="primary"
        size="lg"
        rounded="pill"
        loading={navigating}
        onClick={onMeetSaathi}
        className="w-full"
      >
        Meet Saathi
      </GlassButton>
    </div>
  );
}
