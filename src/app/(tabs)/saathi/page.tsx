import { Suspense } from "react";
import { GlassSkeleton } from "@/components/glass";
import { ChatPanel } from "@/components/saathi/ChatPanel";

export default function SaathiPage() {
  return (
    <main className="px-4 pt-4">
      <Suspense fallback={<GlassSkeleton variant="card" className="h-72 w-full" />}>
        <ChatPanel />
      </Suspense>
    </main>
  );
}
