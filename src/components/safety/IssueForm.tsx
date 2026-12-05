"use client";

import { useState } from "react";
import { ref, uploadBytes } from "firebase/storage";
import { Camera, Send } from "lucide-react";
import { ErrorBanner, GlassButton, GlassSurface } from "@/components/glass";
import { getFirebaseAuth, getFirebaseStorage } from "@/lib/firebase/client";

const CATEGORIES = [
  { id: "harassment", label: "Harassment / Unsafe" },
  { id: "overcrowding", label: "Overcrowding" },
  { id: "theft", label: "Theft / Lost Item" },
  { id: "infrastructure", label: "Broken Lift / Lighting" },
  { id: "overcharging", label: "Auto / Cab Overcharge" },
  { id: "accident", label: "Accident" },
  { id: "cleanliness", label: "Cleanliness" },
  { id: "other", label: "Other" },
] as const;

export function IssueForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const [category, setCategory] = useState<string>("infrastructure");
  const [severity, setSeverity] = useState<1 | 2 | 3>(2);
  const [note, setNote] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user) {
        throw new Error("Please complete sign-in before reporting an issue.");
      }
      const token = await user.getIdToken();

      const coords = await new Promise<{ lat: number; lng: number }>((resolve) => {
        if (!navigator.geolocation) {
          resolve({ lat: 18.5204, lng: 73.8567 });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => resolve({ lat: 18.5204, lng: 73.8567 }),
          { timeout: 3500 },
        );
      });

      let photoStoragePath: string | null = null;
      if (photo) {
        const ext = photo.name.split(".").pop()?.toLowerCase() ?? "jpg";
        const safeExt = ["jpg", "jpeg", "png", "webp"].includes(ext)
          ? ext
          : "jpg";
        const path = `issues/${user.uid}/${crypto.randomUUID()}.${safeExt}`;
        const storage = getFirebaseStorage();
        await uploadBytes(ref(storage, path), photo, {
          contentType: photo.type || "image/jpeg",
        });
        photoStoragePath = path;
      }

      const res = await fetch("/api/issues", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "X-Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          category,
          severity,
          note: note.trim(),
          lat: coords.lat,
          lng: coords.lng,
          anonymous,
          photoStoragePath,
        }),
      });

      const data = (await res.json()) as {
        error?: { code: string; message: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? `Issue API HTTP ${res.status}`);
      }

      setNote("");
      setPhoto(null);
      setSuccessMsg("Issue reported and station safety insights updated.");
      onSubmitted?.();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not submit issue report.";
      console.error(
        "[Romi:IssueForm]",
        JSON.stringify({ code: "ISSUE_SUBMIT_FAILED", message }),
      );
      setError({ code: "ISSUE_SUBMIT_FAILED", message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassSurface variant="elevated" className="space-y-4 p-5">
      <h2 className="text-[18px] font-bold text-[var(--ink-primary)]">
        Report Transit or Area Issue
      </h2>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[12px] font-semibold text-[var(--ink-muted)]">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 text-[13px] text-[var(--ink-primary)]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[12px] font-semibold text-[var(--ink-muted)]">
            Severity
            <select
              value={severity}
              onChange={(e) =>
                setSeverity(Number(e.target.value) as 1 | 2 | 3)
              }
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 text-[13px] text-[var(--ink-primary)]"
            >
              <option value={1}>Low (1)</option>
              <option value={2}>Medium (2)</option>
              <option value={3}>High (3)</option>
            </select>
          </label>
        </div>

        <textarea
          rows={3}
          required
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Describe location, station gate, lighting, or safety concern..."
          className="w-full rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] p-3 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 text-[13px] font-medium text-[var(--ink-primary)]">
            <Camera className="h-4 w-4" />
            {photo ? photo.name.slice(0, 18) : "Attach photo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
          </label>

          <label className="inline-flex min-h-[44px] items-center gap-2 text-[13px] text-[var(--ink-primary)]">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="h-4 w-4"
            />
            Anonymous public report
          </label>
        </div>

        {error && <ErrorBanner code={error.code} message={error.message} />}

        {successMsg && (
          <p className="rounded-[var(--radius-control)] bg-[var(--ok)]/15 px-3 py-2 text-[13px] font-medium text-[var(--ok)]">
            {successMsg}
          </p>
        )}

        <GlassButton
          type="submit"
          variant="primary"
          disabled={submitting || !note.trim()}
          className="w-full min-h-[48px]"
        >
          <Send className="h-4 w-4" />
          {submitting ? "Submitting..." : "Submit Issue Report"}
        </GlassButton>
      </form>
    </GlassSurface>
  );
}
