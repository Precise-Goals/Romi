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
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)",
      }}
    >
      <div className="pointer-events-auto liquid-glass-elevated flex w-full max-w-md items-center justify-between gap-1.5 rounded-[32px] p-2 border border-black/10 dark:border-white/15 shadow-xl backdrop-blur-2xl">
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
                className="group relative -mt-4 flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border transition-transform duration-[140ms] ease-[var(--ease-decel)] group-active:scale-[0.95] ${
                    isActive
                      ? "border-black dark:border-white bg-black text-white dark:bg-white dark:text-black shadow-md ring-2 ring-black/20 dark:ring-white/20"
                      : "border-neutral-800 bg-neutral-900 text-white dark:border-neutral-200 dark:bg-neutral-100 dark:text-black shadow-sm"
                  }`}
                >
                  <Icon
                    className="h-5 w-5"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </span>
                <span
                  className={`text-[10px] tracking-tight ${
                    isActive
                      ? "font-bold text-black dark:text-white"
                      : "font-medium text-neutral-500"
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
              className={`flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 rounded-[20px] px-2 py-2 transition-[transform,color,background-color] duration-[140ms] ease-[var(--ease-decel)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                isActive
                  ? "bg-black text-white dark:bg-white dark:text-black shadow-xs font-semibold"
                  : "text-neutral-500 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 font-medium"
              }`}
            >
              <Icon
                className="h-4.5 w-4.5"
                strokeWidth={isActive ? 2.25 : 1.75}
                aria-hidden="true"
              />
              <span className="text-[11px] leading-none tracking-tight">
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
