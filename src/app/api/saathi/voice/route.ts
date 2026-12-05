import { NextRequest, NextResponse } from "next/server";
import {
  detectEmergencyKeyword,
  sanitizePromptContext,
  type SaathiPromptContext,
} from "@/lib/ai/prompt";
import {
  runSarvamChat,
  synthesizeSarvamTts,
  transcribeSarvamStt,
} from "@/lib/ai/sarvam";
import { AppError, errorResponse, getRequestId, logError } from "@/lib/errors";
import { verifyBearerToken } from "@/lib/firebase/admin";

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req.headers);

  try {
    let uid: string | null = null;
    if (req.headers.get("authorization")) {
      const auth = await verifyBearerToken(req.headers.get("authorization"));
      uid = auth.uid;
    }

    const form = await req.formData().catch(() => null);
    if (!form) {
      throw new AppError(
        "INVALID_VOICE_PAYLOAD",
        400,
        "Expected multipart form-data with audio file",
      );
    }

    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) {
      throw new AppError(
        "EMPTY_AUDIO",
        400,
        "Audio recording is empty or missing",
      );
    }

    let rawContext: SaathiPromptContext | null = null;
    const contextField = form.get("context");
    if (typeof contextField === "string" && contextField.trim()) {
      try {
        rawContext = JSON.parse(contextField) as SaathiPromptContext;
      } catch {
        rawContext = null;
      }
    }
    const context = sanitizePromptContext(rawContext);

    let stt;
    try {
      stt = await transcribeSarvamStt({
        audioBlob: audio,
        filename: "voice.webm",
        language: context.preferredLanguage,
      });
    } catch (sttErr) {
      // If user speech was inaudible, silent, or background noise, return graceful empty turn rather than 422/error
      if (
        sttErr instanceof AppError &&
        sttErr.code === "SARVAM_STT_EMPTY"
      ) {
        return NextResponse.json(
          {
            ok: true,
            transcript: "",
            languageCode: context.preferredLanguage ?? "en-IN",
            reply: "",
            emptySpeech: true,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      throw sttErr;
    }

    const sosMatch = detectEmergencyKeyword(stt.transcript);
    if (sosMatch) {
      return NextResponse.json(
        {
          ok: true,
          transcript: stt.transcript,
          sosBypass: sosMatch,
          provider: "deterministic-sos",
          model: "rule-engine",
          reply: sosMatch.message,
          toolCalls: [],
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const messages = [{ role: "user" as const, content: stt.transcript }];
    const chatResult = await runSarvamChat({ messages, context, uid });

    let audioBase64: string | undefined;
    let mimeType: string | undefined;
    try {
      const tts = await synthesizeSarvamTts({
        text: chatResult.reply,
        language: context.preferredLanguage,
      });
      audioBase64 = tts.audioBase64;
      mimeType = tts.mimeType;
    } catch (ttsErr) {
      logError("SaathiVoiceAPI:TTS", ttsErr, { requestId });
    }

    return NextResponse.json(
      {
        ok: true,
        transcript: stt.transcript,
        languageCode: stt.languageCode,
        ...chatResult,
        ...(audioBase64 ? { audioBase64, mimeType } : {}),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SaathiVoiceAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
