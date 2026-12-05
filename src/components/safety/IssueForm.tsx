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
    <div className="space-y-4 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 p-6 shadow-sm backdrop-blur-md">
      <h2 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
        Report Transit or Area Issue
      </h2>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5 text-[12px] font-semibold text-neutral-600 dark:text-neutral-400">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[46px] w-full rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 px-3.5 text-[13px] text-neutral-900 dark:text-neutral-100 focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-[12px] font-semibold text-neutral-600 dark:text-neutral-400">
            Severity
            <select
              value={severity}
              onChange={(e) =>
                setSeverity(Number(e.target.value) as 1 | 2 | 3)
              }
              className="min-h-[46px] w-full rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 px-3.5 text-[13px] text-neutral-900 dark:text-neutral-100 focus:outline-none"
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
          className="w-full rounded-[20px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800 p-3.5 text-[14px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 px-4 text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">
            <Camera className="h-4 w-4" strokeWidth={2} />
            {photo ? photo.name.slice(0, 18) : "Attach photo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
          </label>

          <label className="inline-flex min-h-[44px] items-center gap-2 text-[13px] text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Anonymous public report
          </label>
        </div>

        {error && <ErrorBanner code={error.code} message={error.message} />}

        {successMsg && (
          <p className="rounded-[18px] border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-4 py-2.5 text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
            {successMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !note.trim()}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-black dark:border-white bg-black dark:bg-white text-[14px] font-bold text-white dark:text-black shadow-sm transition active:scale-95 disabled:opacity-50"
        >
          <Send className="h-4 w-4" strokeWidth={2} />
          {submitting ? "Submitting..." : "Submit Issue Report"}
        </button>
      </form>
    </div>
  );
}
