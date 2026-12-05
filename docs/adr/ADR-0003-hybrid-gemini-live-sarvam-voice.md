# ADR-0003 — Hybrid ChatGPT-Style Voice Engine (Gemini Live + Sarvam AI)

- **Status:** Accepted
- **Date:** 2026-12-05

## Context
Users expect Saathi to feel like ChatGPT Voice calls—hands-free, natural turn-taking, low latency, and barge-in interruption—while preserving Indian-accent/Marathi/Hindi accuracy and obeying a strict **zero dummy data / zero silent fake fallback** policy.

## Decision
1. **Primary Conversational Engine:** Server Route Handler `/api/saathi/live-token` uses `GEMINI_API_KEY` (`@google/genai` `authTokens.create`) to mint short-lived ephemeral tokens for direct client WebSocket streaming (`GEMINI_LIVE_MODEL`) with full-duplex barge-in and grounded Pune tool execution.
2. **Secondary Real Provider (Explicit Failover):** On Gemini Live WebSocket failure, 429 rate-limit, or unsupported device/network restriction, client logs structured error telemetry and switches to `/api/saathi/voice` backed by **Sarvam AI**: `saarika:v2.5` (Indic/code-mixed STT) -> `sarvam-m` (grounded tool response) -> `bulbul:v3` (natural Indian voice TTS). Text chat (`/api/saathi`) uses Gemini 2.5 Flash primary -> Sarvam `sarvam-m` secondary.
3. **Hard Safety & Error Policy:** Pre-LLM deterministic scanner intercepts emergency triggers (`help`, `attack`, `accident`, `madad`, `मदद`, `bachao`) directly to SOS. If both Gemini and Sarvam fail, return structured `503`, log via `console.error`, and show explicit UI Retry controls (never canned/fake replies).

## Consequences
- Master `GEMINI_API_KEY` and `SARVAM_API_KEY` remain exclusively server-side (`.env` / GCP Secret Manager).
- Requires Web Audio `AudioContext` gesture unlock on iOS Safari and explicit `MediaRecorder` / PCM framing tests.
