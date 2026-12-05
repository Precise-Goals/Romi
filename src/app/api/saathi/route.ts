import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  isTransientAiError,
  runGeminiChat,
  type SaathiChatMessage,
} from "@/lib/ai/gemini";
import {
  detectEmergencyKeyword,
  sanitizePromptContext,
  type SaathiLanguage,
} from "@/lib/ai/prompt";
import { runSarvamChat } from "@/lib/ai/sarvam";
import { AppError, errorResponse, getRequestId, logError } from "@/lib/errors";
import { verifyBearerToken } from "@/lib/firebase/admin";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});

const bodySchema = z.object({
  messages: z.array(messageSchema).min(1).max(30),
  context: z
    .object({
      firstName: z.string().max(40).nullable().optional(),
      preferredLanguage: z.enum(["en", "hi", "mr"]).nullable().optional(),
      coarseLocation: z
        .object({
          lat: z.number().finite(),
          lng: z.number().finite(),
          area: z.string().max(80).optional(),
        })
        .nullable()
        .optional(),
      activeTrip: z.boolean().optional(),
      activeTripId: z.string().max(128).nullable().optional(),
    })
    .nullable()
    .optional(),
});

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req.headers);

  try {
    let uid: string | null = null;
    if (req.headers.get("authorization")) {
      const auth = await verifyBearerToken(req.headers.get("authorization"));
      uid = auth.uid;
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(
        "INVALID_SAATHI_INPUT",
        400,
        parsed.error.issues[0]?.message ?? "Invalid Saathi chat payload",
      );
    }

    const messages: SaathiChatMessage[] = parsed.data.messages;
    const latestUserMsg =
      [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

    // Deterministic SOS bypass before any LLM call
    const sosMatch = detectEmergencyKeyword(latestUserMsg);
    if (sosMatch) {
      return NextResponse.json(
        {
          ok: true,
          sosBypass: sosMatch,
          provider: "deterministic-sos",
          model: "rule-engine",
          reply: sosMatch.message,
          toolCalls: [],
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const context = sanitizePromptContext({
      firstName: parsed.data.context?.firstName ?? null,
      preferredLanguage:
        (parsed.data.context?.preferredLanguage as SaathiLanguage | null) ??
        "en",
      coarseLocation: parsed.data.context?.coarseLocation ?? null,
      activeTrip: Boolean(parsed.data.context?.activeTrip),
      activeTripId: parsed.data.context?.activeTripId ?? null,
    });

    try {
      const result = await runGeminiChat({ messages, context, uid });
      return NextResponse.json(
        { ok: true, ...result },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    } catch (geminiErr) {
      if (!isTransientAiError(geminiErr)) {
        throw geminiErr;
      }
      logError("SaathiAPI:Failover", geminiErr, {
        requestId,
        reason: "Gemini unavailable, switching to Sarvam AI",
      });

      const fallbackResult = await runSarvamChat({ messages, context, uid });
      return NextResponse.json(
        { ok: true, ...fallbackResult, failoverFrom: "gemini" },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SaathiAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
