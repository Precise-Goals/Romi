import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { executeSaathiTool } from "@/lib/ai/tools";
import { AppError, errorResponse, getRequestId, logError } from "@/lib/errors";
import { verifyBearerToken } from "@/lib/firebase/admin";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(64),
  args: z.record(z.string(), z.unknown()).default({}),
  coarseLocation: z
    .object({
      lat: z.number().finite(),
      lng: z.number().finite(),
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
        "INVALID_TOOL_CALL",
        400,
        parsed.error.issues[0]?.message ?? "Invalid tool payload",
      );
    }

    const result = await executeSaathiTool(parsed.data.name, parsed.data.args, {
      uid,
      coarseLocation: parsed.data.coarseLocation ?? null,
    });

    return NextResponse.json(
      { ok: result.ok, result },
      { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (!(err instanceof AppError)) {
      logError("SaathiToolAPI:POST", err, { requestId });
    }
    const res = errorResponse(err, requestId);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
