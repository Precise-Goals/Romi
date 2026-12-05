import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mintGeminiLiveEphemeralToken } from "@/lib/ai/gemini";
import { sanitizePromptContext } from "@/lib/ai/prompt";
import { AppError, errorResponse, getRequestId, logError } from "@/lib/errors";
import { verifyBearerToken } from "@/lib/firebase/admin";

const bodySchema = z
  .object({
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
      })
      .nullable()
      .optional(),
  })
  .optional();

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req.headers);

  try {
    if (req.headers.get("authorization")) {
      await verifyBearerToken(req.headers.get("authorization"));
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(rawBody);
    const context = parsed.success
      ? sanitizePromptContext(parsed.data?.context)
      : sanitizePromptContext(null);

    const tokenResult = await mintGeminiLiveEphemeralToken(context);

    return NextResponse.json(
      { ok: true, ...tokenResult },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SaathiLiveTokenAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
