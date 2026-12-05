import "server-only";
import {
  GoogleGenAI,
  Modality,
  type Content,
  type Part,
} from "@google/genai";
import { getServerEnv } from "@/lib/env";
import { AppError, logError } from "@/lib/errors";
import {
  buildSaathiSystemPrompt,
  type SaathiPromptContext,
} from "@/lib/ai/prompt";
import {
  SAATHI_GEMINI_FUNCTION_DECLARATIONS,
  executeSaathiTool,
  type SaathiToolExecutionResult,
} from "@/lib/ai/tools";

export interface SaathiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SaathiToolCallTrace {
  id?: string;
  name: string;
  args: Record<string, unknown>;
  result: SaathiToolExecutionResult;
}

export interface SaathiChatResult {
  provider: "gemini" | "sarvam";
  model: string;
  reply: string;
  toolCalls: SaathiToolCallTrace[];
}

export interface RunGeminiChatInput {
  messages: readonly SaathiChatMessage[];
  context?: SaathiPromptContext | null;
  uid?: string | null;
  maxToolSteps?: number;
}

export interface GeminiLiveTokenResult {
  token: string;
  model: string;
  expiresAt: string;
}

function getErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === "number") return rec.status;
    if (typeof rec.statusCode === "number") return rec.statusCode;
  }
  return undefined;
}

export function isTransientAiError(err: unknown): boolean {
  if (err instanceof AppError) {
    return (
      err.code === "GEMINI_UNCONFIGURED" ||
      err.code === "GEMINI_UNAVAILABLE" ||
      err.status === 429 ||
      err.status >= 500
    );
  }
  const status = getErrorStatus(err);
  if (status !== undefined) {
    return status === 429 || status >= 500;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err);
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("timeout") ||
    msg.includes("network") ||
    msg.includes("fetch failed") ||
    msg.includes("econn") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("500")
  );
}

export async function runGeminiChat(
  input: RunGeminiChatInput,
): Promise<SaathiChatResult> {
  const env = getServerEnv();
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new AppError(
      "GEMINI_UNCONFIGURED",
      503,
      "GEMINI_API_KEY is not configured",
    );
    logError("AI:Gemini", err);
    throw err;
  }

  const ai = new GoogleGenAI({ apiKey });
  const systemInstruction = buildSaathiSystemPrompt(input.context);
  const maxSteps = Math.min(6, Math.max(1, input.maxToolSteps ?? 6));

  const contents: Content[] = input.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const toolCalls: SaathiToolCallTrace[] = [];

  try {
    for (let step = 0; step < maxSteps; step += 1) {
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          tools: [
            { functionDeclarations: SAATHI_GEMINI_FUNCTION_DECLARATIONS },
          ],
          temperature: 0.35,
        },
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        const reply = response.text?.trim() || "";
        if (!reply) {
          throw new AppError(
            "GEMINI_EMPTY_RESPONSE",
            502,
            "Gemini returned an empty response",
          );
        }
        return {
          provider: "gemini",
          model: env.GEMINI_MODEL,
          reply,
          toolCalls,
        };
      }

      const modelParts: Part[] =
        response.candidates?.[0]?.content?.parts ??
        functionCalls.map((fc) => ({
          functionCall: {
            name: fc.name ?? "search_places",
            args: fc.args ?? {},
          },
        }));
      contents.push({ role: "model", parts: modelParts });

      const responseParts: Part[] = [];
      for (const fc of functionCalls) {
        const toolName = fc.name ?? "search_places";
        const toolArgs = (fc.args ?? {}) as Record<string, unknown>;
        const result = await executeSaathiTool(toolName, toolArgs, {
          uid: input.uid,
          coarseLocation: input.context?.coarseLocation ?? null,
        });

        toolCalls.push({
          ...(fc.id ? { id: fc.id } : {}),
          name: toolName,
          args: toolArgs,
          result,
        });

        responseParts.push({
          functionResponse: {
            ...(fc.id ? { id: fc.id } : {}),
            name: toolName,
            response: result.ok
              ? { output: result.data }
              : { error: result.error },
          },
        });
      }

      contents.push({ role: "user", parts: responseParts });
    }

    // Final synthesis turn after reaching tool-step budget
    const finalResponse = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.35,
      },
    });

    const finalText = finalResponse.text?.trim();
    if (!finalText) {
      throw new AppError(
        "GEMINI_EMPTY_RESPONSE",
        502,
        "Gemini failed to produce a final response",
      );
    }

    return {
      provider: "gemini",
      model: env.GEMINI_MODEL,
      reply: finalText,
      toolCalls,
    };
  } catch (err) {
    logError("AI:Gemini", err, { model: env.GEMINI_MODEL });
    if (err instanceof AppError) {
      throw err;
    }
    const status = getErrorStatus(err) ?? 503;
    throw new AppError(
      "GEMINI_UNAVAILABLE",
      status >= 400 ? status : 503,
      "Gemini AI request failed",
    );
  }
}

export async function mintGeminiLiveEphemeralToken(
  context?: SaathiPromptContext | null,
): Promise<GeminiLiveTokenResult> {
  const env = getServerEnv();
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new AppError(
      "GEMINI_UNCONFIGURED",
      503,
      "GEMINI_API_KEY is not configured for Gemini Live",
    );
    logError("AI:GeminiLiveToken", err);
    throw err;
  }

  const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: env.GEMINI_LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: buildSaathiSystemPrompt(context),
            tools: [
              { functionDeclarations: SAATHI_GEMINI_FUNCTION_DECLARATIONS },
            ],
          },
        },
      },
    });

    if (!token.name) {
      throw new AppError(
        "GEMINI_LIVE_TOKEN_ERROR",
        502,
        "Gemini Live token creation returned an empty token",
      );
    }

    return {
      token: token.name,
      model: env.GEMINI_LIVE_MODEL,
      expiresAt: expireTime,
    };
  } catch (err) {
    logError("AI:GeminiLiveToken", err, { model: env.GEMINI_LIVE_MODEL });
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "GEMINI_LIVE_UNAVAILABLE",
      503,
      "Failed to mint Gemini Live ephemeral token",
    );
  }
}
