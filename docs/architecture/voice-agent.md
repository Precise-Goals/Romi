# Saathi Conversational AI & Voice Call Architecture

> Implements ChatGPT-call-style conversational voice + tool-grounded chat per [ADR-0003](../adr/ADR-0003-hybrid-gemini-live-sarvam-voice.md) and [raw.md](../raw.md) §10.

---

## 1. Dual-Engine Voice Call State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> UnlockingAudio: Tap Call Orb (user gesture)
    UnlockingAudio --> ConnectingLive: AudioContext + Mic granted
    UnlockingAudio --> PermissionError: Mic denied (console.error + instructions)

    ConnectingLive --> Listening: Gemini Live WS open (ephemeral token)
    ConnectingLive --> SarvamVoiceReady: Gemini Live failed -> switch to Sarvam turn mode

    Listening --> Processing: Speech end (VAD silence)
    Processing --> Speaking: Model audio / TTS chunk arrives
    Speaking --> Listening: Playback finished OR user barge-in detected
    Speaking --> EmergencySOS: Deterministic keyword detected -> /safety SOS

    Listening --> BothFailedError: Gemini & Sarvam error
    Processing --> BothFailedError: Gemini & Sarvam error
    BothFailedError --> ConnectingLive: User taps Retry
    Speaking --> Idle: End Call
    Listening --> Idle: End Call
```

---

## 2. Primary vs Secondary Real Provider Flow (No Fake Fallbacks)

1. **Primary Voice Path — Gemini Multimodal Live (`@google/genai`):**
   - `POST /api/saathi/live-token` (auth-gated) mints a short-lived ephemeral token using `GEMINI_API_KEY` scoped to `GEMINI_LIVE_MODEL` (`uses: 1`, `expire_time: +15m`). Master key never reaches browser.
   - Client streams 16 kHz PCM microphone chunks (`echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`) over `wss://generativelanguage.googleapis.com/...` and plays streamed PCM audio via `AudioWorklet`.
   - RMS / VAD energy threshold triggers immediate audio playback stop (**barge-in**) when user speaks mid-sentence.
   - Tool calls emitted over Live session execute against `/api/saathi/tool` (same Zod-validated Pune tool executor as text chat).
2. **Secondary Voice Path — Sarvam AI (`/api/saathi/voice`):**
   - Activated automatically ONLY when Gemini Live fails to connect, returns `429`/5xx, drops unexpectedly, or browser WebSocket audio fails.
   - Logs structured error via `console.error("[Romi:Voice] Gemini Live unavailable, switching to Sarvam", ...)`.
   - Client captures speech segment via client VAD + `MediaRecorder` -> sends multipart audio to `POST /api/saathi/voice`:
     1. **STT:** Sarvam `saarika:v2.5` transcribes English / Hindi / Marathi / Hinglish speech.
     2. **Reasoning + Tools:** Sarvam `sarvam-m` runs grounded Pune tool loop (`search_places`, `get_station_info`, `plan_route`, `nearest_emergency`, `build_itinerary`, etc.).
     3. **TTS:** Sarvam `bulbul:v3` returns natural Indian-accented speech audio streamed back to `AudioContext`.
3. **Hard Error State (Both Fail):**
   - Never fabricate a canned reply! Return structured `503` `{ error: { code: "AI_PROVIDERS_UNAVAILABLE", message, requestId } }`, log via `console.error`, and show a Liquid Glass banner: *"Voice & AI providers are temporarily unreachable"* with **Retry Voice** and **Switch to Map/Text** buttons.

---

## 3. Grounding, Privacy & Deterministic SOS Guardrails

- **Pre-LLM SOS Bypass:** Client + server regex checks (`\b(help|emergency|attack|accident|sos|bachao|madad|मदद)\b`) BEFORE invoking Gemini or Sarvam; immediately routes to SOS confirmation + `tel:112` + nearest police/hospital.
- **Zero-PII Prompt Context:** Only `{ firstName, preferredLanguage, coarseLocation (~500m), activeTripStatus }` enters system instructions. Never send `pan`, `email`, `phone`, `permanentAddress`, `dob`, or `romiId`.
- **Write Confirmation:** `log_issue`, `start_trip`, and `end_trip` always render an explicit interactive Liquid Glass confirmation card before executing any Firestore mutation.
- **No Hallucinated Places:** System prompt strictly forbids naming any Pune POI/station not returned by tool executors (`public/data/*.geojson` + ORS + Firestore).
