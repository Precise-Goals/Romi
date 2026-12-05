import "server-only";
import { getServerEnv } from "@/lib/env";
import { AppError, logError } from "@/lib/errors";
import {
  buildSaathiSystemPrompt,
  type SaathiLanguage,
  type SaathiPromptContext,
} from "@/lib/ai/prompt";
import {
  SAATHI_OPENAI_TOOLS,
  executeSaathiTool,
} from "@/lib/ai/tools";
import type {
  SaathiChatMessage,
  SaathiChatResult,
  SaathiToolCallTrace,
} from "@/lib/ai/gemini";

export interface RunSarvamChatInput {
  messages: readonly SaathiChatMessage[];
  context?: SaathiPromptContext | null;
  uid?: string | null;
  maxToolSteps?: number;
}

export interface SarvamSttResult {
  transcript: string;
  languageCode: string;
}

export interface SarvamTtsResult {
  audioBase64: string;
  mimeType: string;
}

interface SarvamToolCall {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

interface SarvamChatResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: SarvamToolCall[];
    };
  }>;
}

type OpenAiLikeMessage =
  | { role: "system" | "user" | "assistant"; content: string | null; tool_calls?: SarvamToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const SARVAM_TIMEOUT_MS = 18_000;

export function toSarvamLanguageCode(lang?: SaathiLanguage | null): string {
  if (lang === "hi") return "hi-IN";
  if (lang === "mr") return "mr-IN";
  return "en-IN";
}

function getSarvamConfig(): { apiKey: string; baseUrl: string; chatModel: string; sttModel: string; ttsModel: string } {
  const env = getServerEnv();
  const apiKey = env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    const err = new AppError(
      "SARVAM_UNCONFIGURED",
      503,
      "SARVAM_API_KEY is not configured",
    );
    logError("AI:Sarvam", err);
    throw err;
  }
  return {
    apiKey,
    baseUrl: env.SARVAM_BASE_URL.replace(/\/+$/, ""),
    chatModel: env.SARVAM_CHAT_MODEL,
    sttModel: env.SARVAM_STT_MODEL,
    ttsModel: env.SARVAM_TTS_MODEL,
  };
}

function parseToolArgs(rawArgs?: string): Record<string, unknown> {
  if (!rawArgs) return {};
  try {
    const parsed = JSON.parse(rawArgs);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function runSarvamChat(
  input: RunSarvamChatInput,
): Promise<SaathiChatResult> {
  const cfg = getSarvamConfig();
  const maxSteps = Math.min(6, Math.max(1, input.maxToolSteps ?? 6));

  const messages: OpenAiLikeMessage[] = [
    { role: "system", content: buildSaathiSystemPrompt(input.context) },
    ...input.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];

  const toolCalls: SaathiToolCallTrace[] = [];

  try {
    for (let step = 0; step < maxSteps; step += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);

      let res: Response;
      try {
        res = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": cfg.apiKey,
          },
          body: JSON.stringify({
            model: cfg.chatModel,
            messages,
            tools: SAATHI_OPENAI_TOOLS,
            temperature: 0.35,
          }),
          signal: controller.signal,
          cache: "no-store",
        });
      } finally {
        clearTimeout(timer);
      }

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new AppError(
          "SARVAM_UPSTREAM_ERROR",
          res.status >= 500 ? 502 : res.status,
          `Sarvam chat failed (${res.status}): ${body.slice(0, 160)}`,
        );
      }

      const data = (await res.json()) as SarvamChatResponse;
      const msg = data.choices?.[0]?.message;
      if (!msg) {
        throw new AppError(
          "SARVAM_EMPTY_RESPONSE",
          502,
          "Sarvam chat returned no message choices",
        );
      }

      const pendingCalls = msg.tool_calls;
      if (!pendingCalls || pendingCalls.length === 0) {
        const reply = msg.content?.trim() || "";
        if (!reply) {
          throw new AppError(
            "SARVAM_EMPTY_RESPONSE",
            502,
            "Sarvam chat returned an empty reply",
          );
        }
        return {
          provider: "sarvam",
          model: cfg.chatModel,
          reply,
          toolCalls,
        };
      }

      messages.push({
        role: "assistant",
        content: msg.content ?? null,
        tool_calls: pendingCalls,
      });

      for (const tc of pendingCalls) {
        const toolName = tc.function?.name ?? "search_places";
        const toolArgs = parseToolArgs(tc.function?.arguments);
        const result = await executeSaathiTool(toolName, toolArgs, {
          uid: input.uid,
          coarseLocation: input.context?.coarseLocation ?? null,
        });

        toolCalls.push({
          ...(tc.id ? { id: tc.id } : {}),
          name: toolName,
          args: toolArgs,
          result,
        });

        messages.push({
          role: "tool",
          tool_call_id: tc.id ?? `${toolName}_${toolCalls.length}`,
          content: JSON.stringify(result.ok ? result.data : result.error),
        });
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);
    let finalRes: Response;
    try {
      finalRes = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": cfg.apiKey,
        },
        body: JSON.stringify({
          model: cfg.chatModel,
          messages,
          temperature: 0.35,
        }),
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      clearTimeout(timer);
    }

    if (!finalRes.ok) {
      throw new AppError(
        "SARVAM_UPSTREAM_ERROR",
        502,
        `Sarvam final turn failed (${finalRes.status})`,
      );
    }

    const finalData = (await finalRes.json()) as SarvamChatResponse;
    const finalReply = finalData.choices?.[0]?.message?.content?.trim();
    if (!finalReply) {
      throw new AppError(
        "SARVAM_EMPTY_RESPONSE",
        502,
        "Sarvam failed to produce a final reply",
      );
    }

    return {
      provider: "sarvam",
      model: cfg.chatModel,
      reply: finalReply,
      toolCalls,
    };
  } catch (err) {
    logError("AI:Sarvam", err, { model: cfg.chatModel });
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "SARVAM_UNAVAILABLE",
      503,
      "Sarvam AI service is temporarily unreachable",
    );
  }
}

export async function transcribeSarvamStt(params: {
  audioBlob: Blob;
  filename?: string;
  language?: SaathiLanguage | null;
}): Promise<SarvamSttResult> {
  const cfg = getSarvamConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);

  try {
    const rawBuffer = Buffer.from(await params.audioBlob.arrayBuffer());
    // Strip codec parameters like ;codecs=opus which causes Sarvam 400
    const rawType = params.audioBlob.type || "audio/webm";
    let cleanType = (rawType.split(";")[0] ?? "audio/webm").trim().toLowerCase();
    if (!cleanType || cleanType === "application/octet-stream") {
      cleanType = "audio/webm";
    }

    let outFilename = params.filename ?? "audio.webm";
    if (cleanType === "audio/wav" || cleanType === "audio/x-wav") {
      outFilename = outFilename.endsWith(".wav") ? outFilename : `${outFilename}.wav`;
    } else if (cleanType === "audio/mp3" || cleanType === "audio/mpeg") {
      outFilename = outFilename.endsWith(".mp3") ? outFilename : `${outFilename}.mp3`;
    } else if (cleanType === "audio/webm") {
      outFilename = outFilename.endsWith(".webm") ? outFilename : `${outFilename}.webm`;
    }

    const cleanBlob = new Blob([rawBuffer], { type: cleanType });

    const form = new FormData();
    form.append("file", cleanBlob, outFilename);
    form.append("model", cfg.sttModel);
    if (params.language) {
      form.append("language_code", toSarvamLanguageCode(params.language));
    } else {
      form.append("language_code", "unknown");
    }

    const res = await fetch(`${cfg.baseUrl}/speech-to-text`, {
      method: "POST",
      headers: {
        "api-subscription-key": cfg.apiKey,
      },
      body: form,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AppError(
        "SARVAM_STT_ERROR",
        502,
        `Sarvam STT failed (${res.status}): ${body.slice(0, 140)}`,
      );
    }

    const data = (await res.json()) as {
      transcript?: string;
      language_code?: string;
    };

    const transcript = data.transcript?.trim() ?? "";
    if (!transcript) {
      throw new AppError(
        "SARVAM_STT_EMPTY",
        422,
        "Could not transcribe speech audio clearly",
      );
    }

    return {
      transcript,
      languageCode:
        data.language_code ?? toSarvamLanguageCode(params.language),
    };
  } catch (err) {
    logError("AI:SarvamSTT", err, { model: cfg.sttModel });
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "SARVAM_STT_UNAVAILABLE",
      503,
      "Sarvam speech-to-text is temporarily unreachable",
    );
  } finally {
    clearTimeout(timer);
  }
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[*_`~#|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function synthesizeSarvamTts(params: {
  text: string;
  language?: SaathiLanguage | null;
}): Promise<SarvamTtsResult> {
  const cfg = getSarvamConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SARVAM_TIMEOUT_MS);
  const cleanText = stripMarkdownForSpeech(params.text).slice(0, 1500);

  try {
    const res = await fetch(`${cfg.baseUrl}/text-to-speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": cfg.apiKey,
      },
      body: JSON.stringify({
        text: cleanText,
        target_language_code: toSarvamLanguageCode(params.language),
        model: cfg.ttsModel,
        speaker: "priya",
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AppError(
        "SARVAM_TTS_ERROR",
        502,
        `Sarvam TTS failed (${res.status}): ${body.slice(0, 140)}`,
      );
    }

    const data = (await res.json()) as { audios?: string[] };
    const audioBase64 = data.audios?.[0];
    if (!audioBase64) {
      throw new AppError(
        "SARVAM_TTS_EMPTY",
        502,
        "Sarvam TTS returned no audio payload",
      );
    }

    return {
      audioBase64,
      mimeType: "audio/wav",
    };
  } catch (err) {
    logError("AI:SarvamTTS", err, { model: cfg.ttsModel });
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "SARVAM_TTS_UNAVAILABLE",
      503,
      "Sarvam text-to-speech is temporarily unreachable",
    );
  } finally {
    clearTimeout(timer);
  }
}
