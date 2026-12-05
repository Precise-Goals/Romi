import { Suspense, type ReactNode } from "react";
import { GlassSkeleton, OfflineBanner } from "@/components/glass";
import { BottomNav } from "@/components/nav/BottomNav";

function TabsShellFallback() {
  return (
    <div className="mx-auto flex min-h-dvh-safe w-full max-w-2xl flex-col gap-4 px-4 pt-6 pb-28">
      <GlassSkeleton variant="banner" label="Loading view" />
      <GlassSkeleton variant="card" lines={4} label="Loading content" />
    </div>
  );
}

export default function TabsLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <div className="relative min-h-dvh-safe bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto max-w-2xl px-4 pt-safe">
        <div className="pointer-events-auto pt-2">
          <OfflineBanner />
        </div>
      </div>

      <main className="min-h-dvh-safe">
        <Suspense fallback={<TabsShellFallback />}>{children}</Suspense>
      </main>

      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
    </div>
  );
}
