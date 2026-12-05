"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  Bus,
  Coffee,
  CreditCard,
  Hotel,
  Landmark,
  LocateFixed,
  Search,
  Shield,
  Sparkles,
  Train,
  TrainFront,
  X,
  type LucideIcon,
} from "lucide-react";
import type { MobilityCategory, PuneMobilityItem } from "@/lib/data/puneData";

export interface LayerChip {
  id: MobilityCategory;
  label: string;
  icon: LucideIcon;
}

export const EXPLORE_LAYER_CHIPS: readonly LayerChip[] = [
  { id: "metro", label: "Metro", icon: TrainFront },
  { id: "rail", label: "Rail", icon: Train },
  { id: "bus", label: "Bus", icon: Bus },
  { id: "hospital", label: "Hospital", icon: Building2 },
  { id: "police", label: "Police", icon: Shield },
  { id: "tourist", label: "Tourist", icon: Landmark },
  { id: "stay", label: "Stay", icon: Hotel },
  { id: "food", label: "Food", icon: Coffee },
  { id: "atm", label: "ATM", icon: CreditCard },
  { id: "toilets", label: "Toilets", icon: Sparkles },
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
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto flex max-w-3xl flex-col gap-2.5 px-3 pt-safe">
      <div className="pointer-events-auto relative mt-2 flex items-center gap-2">
        <div className="flex min-h-[50px] flex-1 items-center gap-2.5 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 px-4 shadow-sm backdrop-blur-md">
          <Search
            className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400"
            strokeWidth={2}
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
            className="min-w-0 flex-1 bg-transparent text-[14px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onLocateMe}
          disabled={locating}
          aria-label="Center map on my location"
          className="inline-flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 text-neutral-900 dark:text-neutral-100 shadow-sm backdrop-blur-md transition hover:bg-neutral-100 dark:hover:bg-neutral-800 active:scale-95 disabled:opacity-50"
        >
          <LocateFixed className={`h-5 w-5 ${locating ? "animate-spin" : ""}`} strokeWidth={2} aria-hidden="true" />
        </button>

        {focused && suggestions.length > 0 && (
          <ul
            role="listbox"
            aria-label="Search suggestions"
            className="absolute inset-x-0 top-[58px] z-40 max-h-72 overflow-y-auto rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 p-2 shadow-lg backdrop-blur-lg"
          >
            {suggestions.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handlePick(item)}
                  className="flex min-h-[46px] w-full items-center justify-between gap-2 rounded-[20px] px-3.5 py-2.5 text-left transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
                      {item.name}
                    </p>
                    {item.line && (
                      <p className="truncate text-[12px] text-neutral-500 dark:text-neutral-400">
                        {item.line} line
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-neutral-600 dark:text-neutral-400">
                    {item.category}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Layer toggle chips - Pure Monochrome */}
      <div
        role="group"
        aria-label="Map layer filters"
        className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 no-scrollbar"
      >
        {EXPLORE_LAYER_CHIPS.map((chip) => {
          const active = activeLayers.has(chip.id);
          const Icon = chip.icon;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleLayer(chip.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-all duration-150 active:scale-95 ${
                active
                  ? "bg-black text-white dark:bg-white dark:text-black border border-black dark:border-white shadow-sm"
                  : "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
