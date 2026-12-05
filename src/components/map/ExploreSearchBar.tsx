"use client";

import { useMemo, useState } from "react";
import { LocateFixed, Search, X } from "lucide-react";
import { GlassButton } from "@/components/glass";
import type { MobilityCategory, PuneMobilityItem } from "@/lib/data/puneData";

export interface LayerChip {
  id: MobilityCategory;
  label: string;
}

export const EXPLORE_LAYER_CHIPS: readonly LayerChip[] = [
  { id: "metro", label: "Metro" },
  { id: "rail", label: "Rail" },
  { id: "bus", label: "Bus" },
  { id: "hospital", label: "Hospital" },
  { id: "police", label: "Police" },
  { id: "tourist", label: "Tourist" },
  { id: "stay", label: "Stay" },
  { id: "food", label: "Food" },
  { id: "atm", label: "ATM" },
  { id: "toilets", label: "Toilets" },
];

export interface ExploreSearchBarProps {
  items: readonly PuneMobilityItem[];
  activeLayers: ReadonlySet<MobilityCategory>;
  onToggleLayer: (category: MobilityCategory) => void;
  onSelectItem: (item: PuneMobilityItem) => void;
  onLocateMe: () => void;
  locating?: boolean;
}

export function ExploreSearchBar({
  items,
  activeLayers,
  onToggleLayer,
  onSelectItem,
  onLocateMe,
  locating = false,
}: ExploreSearchBarProps) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches: PuneMobilityItem[] = [];
    for (const item of items) {
      const hay =
        `${item.name} ${item.category} ${item.line ?? ""} ${item.address ?? ""}`.toLowerCase();
      if (hay.includes(q)) {
        matches.push(item);
        if (matches.length >= 7) break;
      }
    }
    return matches;
  }, [items, query]);

  const handlePick = (item: PuneMobilityItem) => {
    setQuery(item.name);
    setFocused(false);
    onSelectItem(item);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto flex max-w-2xl flex-col gap-2 px-3 pt-safe">
      <div className="pointer-events-auto relative mt-2 flex items-center gap-2">
        <div className="liquid-glass-elevated flex min-h-[46px] flex-1 items-center gap-2 rounded-[var(--radius-pill)] px-3.5">
          <Search
            className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setTimeout(() => setFocused(false), 160);
            }}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Pune Metro, hospitals, spots..."
            aria-label="Search Pune stations and places"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-pill)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <GlassButton
          variant="ghost"
          size="icon"
          rounded="pill"
          loading={locating}
          onClick={onLocateMe}
          aria-label="Center map on my location"
          className="liquid-glass-elevated shrink-0"
        >
          <LocateFixed className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </GlassButton>

        {focused && suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Search suggestions"
            className="liquid-glass-elevated absolute inset-x-0 top-[54px] z-40 max-h-64 overflow-y-auto rounded-[var(--radius-card)] p-1.5"
          >
            {suggestions.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handlePick(item)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-2 text-left transition-colors hover:bg-[var(--ink-primary)]/8"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">
                      {item.name}
                    </p>
                    {item.line && (
                      <p className="truncate text-[12px] text-[var(--ink-muted)]">
                        {item.line} line
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-[var(--radius-pill)] bg-[var(--ink-primary)]/8 px-2 py-0.5 text-[11px] font-semibold uppercase text-[var(--ink-muted)]">
                    {item.category}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Layer toggle chips */}
      <div
        role="group"
        aria-label="Map layer filters"
        className="pointer-events-auto flex gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {EXPLORE_LAYER_CHIPS.map((chip) => {
          const active = activeLayers.has(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleLayer(chip.id)}
              className={`min-h-[38px] shrink-0 rounded-[var(--radius-pill)] px-3.5 py-1.5 text-[13px] font-semibold transition-[transform,background-color,color,border-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.97] ${
                active
                  ? "bg-[var(--saffron)] text-[#11101C] border border-black/10 shadow-[0_6px_18px_-6px_rgba(255,122,0,0.45)]"
                  : "liquid-glass text-[var(--ink-primary)]"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
