import { NextResponse } from "next/server";
import {
  hasCryptoConfig,
  hasFirebaseAdminConfig,
  hasGeminiConfig,
  hasOrsConfig,
  hasSarvamConfig,
} from "@/lib/env";

export async function GET(): Promise<NextResponse> {
  const region = process.env.GCP_REGION?.trim() || "asia-southeast1";
  const firebaseProjectId =
    process.env.FIREBASE_ADMIN_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    "gdp-event-jmgah5";

  return NextResponse.json(
    {
      status: "ok",
      region,
      firebaseProjectId,
      checks: {
        firebaseAdminConfigured: hasFirebaseAdminConfig(),
        orsConfigured: hasOrsConfig(),
        geminiConfigured: hasGeminiConfig(),
        sarvamConfigured: hasSarvamConfig(),
        cryptoConfigured: hasCryptoConfig(),
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
