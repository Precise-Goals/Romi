export type SaathiLanguage = "en" | "hi" | "mr";

export interface CoarseLocationContext {
  lat: number;
  lng: number;
  area?: string;
}

/**
 * Strictly non-PII prompt context passed to Saathi LLMs.
 * Never include PAN, email, phone, permanentAddress, dob, romiId, or fullName.
 */
export interface SaathiPromptContext {
  firstName?: string | null;
  preferredLanguage?: SaathiLanguage | null;
  coarseLocation?: CoarseLocationContext | null;
  activeTrip?: boolean;
  activeTripId?: string | null;
}

export interface EmergencySosMatch {
  matched: true;
  keyword: string;
  sosRoute: "/safety";
  emergencyNumber: "112";
  message: string;
}

const ASCII_SOS_REGEX =
  /\b(help|emergency|attack|accident|sos|bachao|madad)\b/i;

const DEVANAGARI_SOS_REGEX =
  /(?:^|[\s.,!?;:()[\]"'/-])(मदद)(?=$|[\s.,!?;:()[\]"'/-])/;

/**
 * Deterministic pre-LLM SOS keyword router.
 * Runs BEFORE any Gemini or Sarvam call so emergency intent is handled immediately.
 */
export function detectEmergencyKeyword(
  input: string,
): EmergencySosMatch | null {
  if (typeof input !== "string" || input.trim().length === 0) {
    return null;
  }

  const asciiMatch = ASCII_SOS_REGEX.exec(input);
  const devMatch = asciiMatch ? null : DEVANAGARI_SOS_REGEX.exec(input);
  const keyword = asciiMatch?.[1] ?? devMatch?.[1];

  if (!keyword) {
    return null;
  }

  return {
    matched: true,
    keyword: keyword.toLowerCase(),
    sosRoute: "/safety",
    emergencyNumber: "112",
    message:
      "Emergency detected. Open SOS immediately or call 112 for police, ambulance, and fire services in Pune.",
  };
}

function roundCoarseCoord(value: number): number {
  return Math.round(value * 500) / 500;
}

/**
 * Picks ONLY non-PII fields from an arbitrary input object.
 */
export function sanitizePromptContext(
  raw?: SaathiPromptContext | null,
): Required<
  Pick<
    SaathiPromptContext,
    "firstName" | "preferredLanguage" | "coarseLocation" | "activeTrip"
  >
> & { activeTripId: string | null } {
  const firstName =
    typeof raw?.firstName === "string" && raw.firstName.trim().length > 0
      ? raw.firstName.trim().slice(0, 40)
      : null;

  const preferredLanguage: SaathiLanguage =
    raw?.preferredLanguage === "hi" || raw?.preferredLanguage === "mr"
      ? raw.preferredLanguage
      : "en";

  let coarseLocation: CoarseLocationContext | null = null;
  if (
    raw?.coarseLocation &&
    typeof raw.coarseLocation.lat === "number" &&
    Number.isFinite(raw.coarseLocation.lat) &&
    typeof raw.coarseLocation.lng === "number" &&
    Number.isFinite(raw.coarseLocation.lng)
  ) {
    coarseLocation = {
      lat: roundCoarseCoord(raw.coarseLocation.lat),
      lng: roundCoarseCoord(raw.coarseLocation.lng),
      ...(typeof raw.coarseLocation.area === "string" &&
      raw.coarseLocation.area.trim().length > 0
        ? { area: raw.coarseLocation.area.trim().slice(0, 60) }
        : {}),
    };
  }

  const activeTrip = Boolean(raw?.activeTrip);
  const activeTripId =
    activeTrip &&
    typeof raw?.activeTripId === "string" &&
    raw.activeTripId.trim().length > 0
      ? raw.activeTripId.trim().slice(0, 64)
      : null;

  return {
    firstName,
    preferredLanguage,
    coarseLocation,
    activeTrip,
    activeTripId,
  };
}

const LANGUAGE_INSTRUCTION: Record<SaathiLanguage, string> = {
  en: "Respond in clear, concise English (Indian phrasing is welcome).",
  hi: "Respond in natural, conversational Hindi (or Hinglish if the user uses Latin script).",
  mr: "Respond in natural, respectful Marathi (or Marathi-English if the user mixes scripts).",
};

/**
 * Builds the zero-PII system prompt for Saathi (both Gemini and Sarvam).
 */
export function buildSaathiSystemPrompt(
  rawContext?: SaathiPromptContext | null,
): string {
  const ctx = sanitizePromptContext(rawContext);

  const lang = ctx.preferredLanguage ?? "en";

  const userLines: string[] = [
    ctx.firstName
      ? `Traveller first name: ${ctx.firstName}`
      : "Traveller first name: Guest",
    `Preferred language: ${lang} (${LANGUAGE_INSTRUCTION[lang]})`,
    ctx.coarseLocation
      ? `Coarse location (~200m grid): ${ctx.coarseLocation.lat}, ${ctx.coarseLocation.lng}${ctx.coarseLocation.area ? ` (${ctx.coarseLocation.area})` : ""}`
      : "Coarse location: Pune city center (18.5204, 73.8567) when unspecified",
    ctx.activeTrip
      ? `Active trip: YES${ctx.activeTripId ? ` (tripId: ${ctx.activeTripId})` : ""}`
      : "Active trip: NO",
  ];

  return [
    "You are Saathi, Romi's urban mobility, Pune Metro & PMPML transit discovery, and personal safety companion for Pune & PCMC.",
    "",
    "SESSION CONTEXT (ZERO-PII):",
    ...userLines,
    "",
    "STRICT GROUNDING & SAFETY RULES:",
    "1. NEVER invent or hallucinate Pune stations, places, addresses, distances, fares, crowd scores, weather, or emergency contacts. Always call the provided tools to look up real data.",
    "2. If a tool returns an error or no matches, state that clearly and suggest trying a nearby Pune area or retrying.",
    "3. For any safety distress or emergency, immediately advise calling 112 and use `nearest_emergency` + `map_action` (`open_sos`).",
    "4. Write mutations (`log_issue`, `start_trip`, `end_trip`) require explicit user confirmation. When the user asks to log an issue or start/end a trip, call the tool without `confirmed: true` so the UI renders a confirmation card.",
    "5. NEVER ask for or repeat sensitive personal data (PAN, email, phone number, permanent address, DOB, or Aadhaar).",
    "6. Keep voice and chat replies concise, warm, and actionable (2–4 short sentences unless the user asks for a detailed itinerary).",
    "7. FORMATTING: For chat itineraries, schedules, or multi-step transit directions, use scannable Markdown headings (`##`), bullet lists, and **bold** place/station names. For voice turns, speak in natural prose without markdown symbols, asterisks, or bullet syntax.",
  ].join("\n");
}
