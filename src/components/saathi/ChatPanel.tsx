"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Compass,
  MapPin,
  Phone,
  Send,
  ShieldAlert,
  Sparkles,
  TrainFront,
  Wrench,
} from "lucide-react";
import { ErrorBanner, GlassButton, GlassSurface } from "@/components/glass";
import { FormattedMessage } from "@/components/saathi/FormattedMessage";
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

const BENTO_SUGGESTIONS = [
  {
    title: "Heritage & Food",
    subtitle: "Cultural itinerary planner",
    prompt: "Plan 5 hours of history and misal from Pune Junction",
    icon: Compass,
  },
  {
    title: "Emergency Lookup",
    subtitle: "24x7 verified Pune services",
    prompt: "Nearest hospital and police station near Deccan",
    icon: ShieldAlert,
  },
  {
    title: "Transit Intel",
    subtitle: "Real-time station crowd level",
    prompt: "How crowded is Swargate Metro right now?",
    icon: TrainFront,
  },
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
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-28 animate-romi-fade-up">
      {/* Bento Companion Header */}
      <GlassSurface
        variant="elevated"
        className="rounded-[28px] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 p-5"
      >
        <div className="flex items-center gap-3.5">
          <LiquidOrb state={loading ? "processing" : "idle"} size="sm" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[18px] font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
                Saathi Guide
              </h1>
              <span className="inline-flex items-center rounded-full bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                AI Companion
              </span>
            </div>
            <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
              Grounded Pune transit, places &amp; emergency intelligence
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SaathiLanguage)}
            className="min-h-[44px] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 text-[12px] font-semibold text-neutral-900 dark:text-neutral-100 cursor-pointer focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="mr">MR</option>
          </select>

          <GlassButton
            variant="primary"
            onClick={() => setVoiceOpen(true)}
            className="min-h-[44px] gap-2 rounded-2xl"
          >
            <Phone className="h-4 w-4" strokeWidth={1.75} />
            Call
          </GlassButton>
        </div>
      </GlassSurface>

      {/* Suggestion Prompts in Bento Grid */}
      {messages.length === 0 && (
        <section className="space-y-2.5">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 px-1">
            Suggested Prompts
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {BENTO_SUGGESTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => void sendMessage(item.prompt)}
                  className="group relative flex flex-col justify-between rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-white/70 dark:bg-neutral-900/60 p-4 text-left transition-all duration-200 hover:border-neutral-400 dark:hover:border-neutral-600 hover:shadow-md active:scale-[0.98]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 mb-3 group-hover:scale-105 transition-transform">
                    <Icon className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h3 className="text-[14px] font-bold text-neutral-900 dark:text-neutral-100">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400 line-clamp-2">
                      {item.prompt}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 group-hover:text-neutral-900 dark:group-hover:text-neutral-100 transition-colors">
                    <span>Ask</span>
                    <Sparkles className="h-3 w-3" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Messages */}
      <div className="space-y-3.5">
        {messages.map((m) => (
          <GlassSurface
            key={m.id}
            variant={m.role === "user" ? "surface" : "elevated"}
            className={`rounded-[28px] p-5 ${
              m.role === "user"
                ? "ml-8 border-neutral-300 dark:border-neutral-700 bg-neutral-100/90 dark:bg-neutral-800/80"
                : "mr-4 border-neutral-200 dark:border-neutral-800"
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              <span>{m.role === "user" ? "You" : "Saathi"}</span>
              {m.provider && <span>{m.provider}</span>}
            </div>
            {m.role === "assistant" ? (
              <FormattedMessage content={m.content} />
            ) : (
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-neutral-900 dark:text-neutral-100">
                {m.content}
              </p>
            )}
            {m.toolCalls && m.toolCalls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-neutral-200 dark:border-neutral-800 pt-2.5">
                {m.toolCalls.map((tc, idx) => (
                  <span
                    key={`${tc.name}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700"
                  >
                    <Wrench className="h-3 w-3" />
                    {tc.name}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => router.push("/explore")}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-black text-white dark:bg-white dark:text-black px-3 py-1 text-[11px] font-semibold transition hover:opacity-90"
                >
                  <MapPin className="h-3 w-3" />
                  Show on map
                </button>
              </div>
            )}
          </GlassSurface>
        ))}

        {loading && (
          <GlassSurface
            variant="elevated"
            className="mr-4 rounded-[28px] border-neutral-200 dark:border-neutral-800 p-5"
            aria-label="Saathi is thinking"
          >
            <div className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              <span>Saathi</span>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-neutral-400 dark:bg-neutral-500 animate-pulse" />
            </div>
            <div className="space-y-2 animate-pulse">
              <div className="h-3 w-3/4 rounded-full bg-neutral-200 dark:bg-neutral-800" />
              <div className="h-3 w-1/2 rounded-full bg-neutral-200 dark:bg-neutral-800" />
            </div>
          </GlassSurface>
        )}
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

      {/* Input bar */}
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
          className="min-h-[50px] flex-1 rounded-[28px] border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 px-5 text-[15px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 shadow-sm"
        />
        <GlassButton
          type="submit"
          variant="primary"
          disabled={loading || !input.trim()}
          className="min-h-[50px] min-w-[50px] rounded-[28px] px-4"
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
