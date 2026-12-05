"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Home, Mic, Route, ShieldCheck } from "lucide-react";

interface NavTab {
  href: string;
  label: string;
  icon: typeof Home;
  isSaathi?: boolean;
}

const TABS: readonly NavTab[] = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/saathi", label: "Saathi", icon: Mic, isSaathi: true },
  { href: "/trips", label: "Trips", icon: Route },
  { href: "/safety", label: "Safety", icon: ShieldCheck },
];

export function BottomNav() {
  const pathname = usePathname() ?? "";

  return (
    <nav
      aria-label="Primary navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)",
      }}
    >
      <div className="pointer-events-auto liquid-glass-elevated flex w-full max-w-md items-end justify-between gap-1 rounded-[var(--radius-sheet)] px-2.5 py-1.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            pathname === tab.href || pathname.startsWith(`${tab.href}/`);

          if (tab.isSaathi) {
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                aria-label="Open Saathi voice assistant"
                className="group relative -mt-5 flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-pill)] px-2 pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saffron)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-[var(--radius-pill)] border transition-transform duration-[140ms] ease-[var(--ease-decel)] group-active:scale-[0.95] ${
                    isActive
                      ? "border-white/50 bg-[var(--saffron)] text-[#11101C] shadow-[0_10px_28px_-6px_rgba(255,122,0,0.62)]"
                      : "border-white/35 bg-[var(--indigo)] text-[#F4F4FA] shadow-[0_10px_28px_-6px_rgba(27,20,100,0.52)]"
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span
                  className={`text-[11px] font-semibold tracking-tight ${
                    isActive
                      ? "text-[var(--saffron)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {tab.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-card)] px-1.5 py-1.5 transition-[transform,color,background-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saffron)] ${
                isActive
                  ? "bg-[var(--saffron)]/16 text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon
                className={`h-5 w-5 ${
                  isActive ? "text-[var(--saffron)]" : "text-current"
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span
                className={`text-[11px] leading-none ${
                  isActive ? "font-semibold text-[var(--ink-primary)]" : "font-medium"
                }`}
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
