"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Phone, Send, Sparkles, Wrench } from "lucide-react";
import { ErrorBanner, GlassButton, GlassSurface } from "@/components/glass";
import { LiquidOrb } from "@/components/saathi/LiquidOrb";
import { VoiceCallSheet } from "@/components/saathi/VoiceCallSheet";
import type { SaathiLanguage, SaathiPromptContext } from "@/lib/ai/prompt";
import { getFirebaseAuth } from "@/lib/firebase/client";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  toolCalls?: Array<{
    name: string;
    result: { ok: boolean; data?: unknown };
  }>;
}

const SUGGESTIONS = [
  "Plan 5 hours of history and misal from Pune Junction",
  "Nearest hospital and police station near Deccan",
  "How crowded is Swargate Metro right now?",
];

export function ChatPanel() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState<SaathiLanguage>("en");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null,
  );
  const [voiceOpen, setVoiceOpen] = useState(false);

  const context: SaathiPromptContext = useMemo(
    () => ({
      preferredLanguage: language,
      coarseLocation: { lat: 18.5204, lng: 73.8567, area: "Pune" },
    }),
    [language],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || loading) return;

      const userMsg: ChatMessageItem = {
        id: crypto.randomUUID(),
        role: "user",
        content: trimmed,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput("");
      setLoading(true);
      setError(null);

      try {
        let token: string | null = null;
        try {
          const auth = getFirebaseAuth();
          token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
        } catch {
          token = null;
        }

        const res = await fetch("/api/saathi", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            messages: nextHistory.map((m) => ({
              role: m.role,
              content: m.content,
            })),
            context,
          }),
        });

        const data = (await res.json()) as {
          ok?: boolean;
          reply?: string;
          provider?: string;
          sosBypass?: { sosRoute: string };
          toolCalls?: ChatMessageItem["toolCalls"];
          error?: { code: string; message: string };
        };

        if (!res.ok || !data.ok) {
          throw new Error(
            data.error?.message ?? `Saathi returned HTTP ${res.status}`,
          );
        }

        if (data.sosBypass) {
          router.push(data.sosBypass.sosRoute);
          return;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.reply ?? "",
            provider: data.provider,
            toolCalls: data.toolCalls,
          },
        ]);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to reach Saathi AI.";
        console.error(
          "[Romi:SaathiChat]",
          JSON.stringify({ code: "SAATHI_CHAT_ERROR", message }),
        );
        setError({ code: "SAATHI_CHAT_ERROR", message });
      } finally {
        setLoading(false);
      }
    },
    [context, loading, messages, router],
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-28">
      <GlassSurface variant="elevated" className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <LiquidOrb state={loading ? "processing" : "idle"} size="sm" />
          <div>
            <h1 className="text-[18px] font-bold tracking-[-0.01em] text-[var(--ink-primary)]">
              Saathi Guide
            </h1>
            <p className="text-[12px] text-[var(--ink-muted)]">
              Grounded Pune transit, places & emergency companion
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SaathiLanguage)}
            className="min-h-[44px] rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-surface)] px-2.5 text-[12px] font-semibold text-[var(--ink-primary)]"
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="mr">MR</option>
          </select>

          <GlassButton
            variant="primary"
            onClick={() => setVoiceOpen(true)}
            className="min-h-[44px] gap-1.5"
          >
            <Phone className="h-4 w-4" strokeWidth={1.75} />
            Call
          </GlassButton>
        </div>
      </GlassSurface>

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void sendMessage(prompt)}
              className="min-h-[44px] rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 py-2 text-left text-[13px] font-medium text-[var(--ink-primary)] backdrop-blur-xl transition active:scale-[0.98]"
            >
              <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-[var(--saffron)]" />
              {prompt}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {messages.map((m) => (
          <GlassSurface
            key={m.id}
            variant={m.role === "user" ? "surface" : "elevated"}
            className={`p-4 ${
              m.role === "user"
                ? "ml-8 border-[var(--saffron)]/30"
                : "mr-4"
            }`}
          >
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)] uppercase">
              <span>{m.role === "user" ? "You" : "Saathi"}</span>
              {m.provider && <span>{m.provider}</span>}
            </div>
            <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--ink-primary)]">
              {m.content}
            </p>
            {m.toolCalls && m.toolCalls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--glass-border)] pt-2">
                {m.toolCalls.map((tc, idx) => (
                  <span
                    key={`${tc.name}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--glass-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]"
                  >
                    <Wrench className="h-3 w-3" />
                    {tc.name}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => router.push("/explore")}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[var(--saffron)]/20 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
                >
                  <MapPin className="h-3 w-3" />
                  Show on map
                </button>
              </div>
            )}
          </GlassSurface>
        ))}
      </div>

      {error && (
        <ErrorBanner
          code={error.code}
          message={error.message}
          onRetry={() => {
            const lastUser = [...messages]
              .reverse()
              .find((m) => m.role === "user");
            if (lastUser) void sendMessage(lastUser.content);
          }}
        />
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about Pune Metro, places, or safety..."
          className="min-h-[48px] flex-1 rounded-[var(--radius-control)] border border-[var(--glass-border)] bg-[var(--glass-elevated)] px-4 text-[15px] text-[var(--ink-primary)] backdrop-blur-2xl placeholder:text-[var(--ink-muted)]"
        />
        <GlassButton
          type="submit"
          variant="primary"
          disabled={loading || !input.trim()}
          className="min-h-[48px] min-w-[48px] px-4"
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
        </GlassButton>
      </form>

      <VoiceCallSheet
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        context={context}
      />
    </div>
  );
}
