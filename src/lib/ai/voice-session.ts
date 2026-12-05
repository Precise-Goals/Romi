"use client";

import { detectEmergencyKeyword, type SaathiPromptContext } from "@/lib/ai/prompt";

export type VoiceEngineState =
  | "idle"
  | "unlocking"
  | "connecting"
  | "listening"
  | "processing"
  | "speaking"
  | "emergency"
  | "error";

export type VoiceProviderMode = "gemini-live" | "sarvam-turn";

export interface VoiceTranscriptItem {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  provider?: string;
}

export interface VoiceSessionCallbacks {
  onStateChange: (state: VoiceEngineState) => void;
  onProviderChange: (provider: VoiceProviderMode) => void;
  onAudioLevel: (level: number) => void;
  onTranscript: (item: VoiceTranscriptItem) => void;
  onEmergency: (keyword: string) => void;
  onError: (err: { code: string; message: string }) => void;
}

/**
 * Full-duplex ChatGPT-style Voice Session Manager.
 * Primary: Ephemeral-token Gemini Live WebSocket.
 * Secondary: Sarvam AI turn loop (/api/saathi/voice) when Gemini Live fails.
 */
export class SaathiVoiceSession {
  private callbacks: VoiceSessionCallbacks;
  private context: SaathiPromptContext;
  private getToken: () => Promise<string | null>;

  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private ws: WebSocket | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private activeAudioEl: HTMLAudioElement | null = null;
  private rafId: number | null = null;
  private muted = false;
  private closed = false;
  private provider: VoiceProviderMode = "gemini-live";
  private lastSpeechAt = 0;
  private isRecordingSpeech = false;

  constructor(options: {
    callbacks: VoiceSessionCallbacks;
    context: SaathiPromptContext;
    getAuthToken: () => Promise<string | null>;
  }) {
    this.callbacks = options.callbacks;
    this.context = options.context;
    this.getToken = options.getAuthToken;
  }

  async start(): Promise<void> {
    this.closed = false;
    this.callbacks.onStateChange("unlocking");

    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.audioCtx = new AudioContextCtor({ sampleRate: 16000 });
      if (this.audioCtx.state === "suspended") {
        await this.audioCtx.resume();
      }

      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      source.connect(this.analyser);

      this.startVadLoop();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Microphone permission or audio setup failed.";
      console.error("[Romi:Voice]", JSON.stringify({ code: "MIC_ERROR", message }));
      this.callbacks.onError({ code: "MIC_ERROR", message });
      this.callbacks.onStateChange("error");
      return;
    }

    await this.connectPrimaryOrFailover();
  }

  private async connectPrimaryOrFailover(): Promise<void> {
    this.callbacks.onStateChange("connecting");

    try {
      const idToken = await this.getToken();
      const res = await fetch("/api/saathi/live-token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ context: this.context }),
      });

      if (!res.ok) {
        throw new Error(`Live token HTTP ${res.status}`);
      }

      const data = (await res.json()) as { token?: string; model?: string };
      if (!data.token) {
        throw new Error("Empty ephemeral token");
      }

      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?access_token=${encodeURIComponent(data.token)}`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(new Error("Gemini Live WebSocket connection timeout"));
        }, 7000);

        ws.onopen = () => {
          window.clearTimeout(timeout);
          this.provider = "gemini-live";
          this.callbacks.onProviderChange("gemini-live");
          ws.send(
            JSON.stringify({
              setup: {
                model: data.model?.startsWith("models/")
                  ? data.model
                  : `models/${data.model ?? "gemini-2.5-flash-native-audio-preview-12-2025"}`,
              },
            }),
          );
          this.callbacks.onStateChange("listening");
          resolve();
        };

        ws.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error("Gemini Live WebSocket handshake failed"));
        };

        ws.onclose = () => {
          if (!this.closed && this.provider === "gemini-live") {
            console.error(
              "[Romi:Voice]",
              JSON.stringify({
                code: "GEMINI_LIVE_CLOSED",
                message: "Gemini Live socket closed; switching to Sarvam turn mode",
              }),
            );
            this.switchToSarvamTurnMode();
          }
        };

        ws.onmessage = (event) => {
          this.handleGeminiWsMessage(event.data);
        };
      });
    } catch (err) {
      console.error(
        "[Romi:Voice]",
        JSON.stringify({
          code: "GEMINI_LIVE_FAILOVER",
          message: err instanceof Error ? err.message : String(err),
        }),
      );
      this.switchToSarvamTurnMode();
    }
  }

  private handleGeminiWsMessage(raw: unknown): void {
    try {
      const parsed = JSON.parse(String(raw)) as {
        serverContent?: {
          modelTurn?: {
            parts?: Array<{
              text?: string;
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
          turnComplete?: boolean;
        };
      };

      const parts = parsed.serverContent?.modelTurn?.parts ?? [];
      for (const part of parts) {
        if (part.text) {
          this.callbacks.onTranscript({
            id: crypto.randomUUID(),
            role: "assistant",
            text: part.text,
            provider: "gemini-live",
          });
        }
        if (part.inlineData?.data && part.inlineData.mimeType?.includes("audio")) {
          this.callbacks.onStateChange("speaking");
          this.playBase64Audio(part.inlineData.data, part.inlineData.mimeType);
        }
      }
      if (parsed.serverContent?.turnComplete && !this.activeAudioEl) {
        this.callbacks.onStateChange("listening");
      }
    } catch {
      // Ignore binary/keepalive control frames
    }
  }

  private switchToSarvamTurnMode(): void {
    if (this.closed) return;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.provider = "sarvam-turn";
    this.callbacks.onProviderChange("sarvam-turn");
    this.callbacks.onStateChange("listening");
    this.startTurnRecorder();
  }

  private startTurnRecorder(): void {
    if (!this.mediaStream || this.closed) return;
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") return;

    const mimeType = "audio/webm";
    const recorder = new MediaRecorder(this.mediaStream, {
      mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm",
    });
    this.audioChunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.audioChunks.push(ev.data);
    };
    recorder.onstop = () => {
      // Force clean audio/webm without ;codecs=opus in blob type
      const blob = new Blob(this.audioChunks, { type: "audio/webm" });
      this.audioChunks = [];
      if (!this.closed && blob.size > 1500) {
        void this.sendSarvamTurn(blob);
      } else if (!this.closed) {
        this.callbacks.onStateChange("listening");
      }
    };
    this.mediaRecorder = recorder;
  }

  private async sendSarvamTurn(audioBlob: Blob): Promise<void> {
    this.callbacks.onStateChange("processing");
    try {
      const idToken = await this.getToken();
      const form = new FormData();
      form.append("audio", audioBlob, "voice.webm");
      form.append("context", JSON.stringify(this.context));

      const res = await fetch("/api/saathi/voice", {
        method: "POST",
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
        body: form,
      });

      const data = (await res.json()) as {
        ok?: boolean;
        transcript?: string;
        reply?: string;
        provider?: string;
        audioBase64?: string;
        mimeType?: string;
        sosBypass?: { keyword: string };
        error?: { code: string; message: string };
      };

      if (!res.ok || !data.ok) {
        throw new Error(data.error?.message ?? `Voice turn HTTP ${res.status}`);
      }

      if (data.transcript) {
        this.callbacks.onTranscript({
          id: crypto.randomUUID(),
          role: "user",
          text: data.transcript,
        });
        const sos = detectEmergencyKeyword(data.transcript);
        if (sos || data.sosBypass) {
          this.callbacks.onEmergency((sos ?? data.sosBypass)!.keyword);
          this.callbacks.onStateChange("emergency");
          return;
        }
      }

      if (data.reply) {
        this.callbacks.onTranscript({
          id: crypto.randomUUID(),
          role: "assistant",
          text: data.reply,
          provider: data.provider ?? "sarvam",
        });
      }

      if (data.audioBase64) {
        this.callbacks.onStateChange("speaking");
        this.playBase64Audio(data.audioBase64, data.mimeType ?? "audio/wav");
      } else {
        this.callbacks.onStateChange("listening");
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Voice turn failed across providers";
      console.error("[Romi:VoiceTurn]", JSON.stringify({ code: "VOICE_TURN_FAILED", message }));
      this.callbacks.onError({ code: "VOICE_TURN_FAILED", message });
      this.callbacks.onStateChange("error");
    }
  }

  private playBase64Audio(base64: string, mimeType: string): void {
    this.stopPlayback();
    const audio = new Audio(`data:${mimeType};base64,${base64}`);
    this.activeAudioEl = audio;
    audio.onended = () => {
      if (this.activeAudioEl === audio) {
        this.activeAudioEl = null;
        if (!this.closed) this.callbacks.onStateChange("listening");
      }
    };
    audio.onerror = () => {
      this.activeAudioEl = null;
      if (!this.closed) this.callbacks.onStateChange("listening");
    };
    void audio.play().catch((err) => {
      console.error("[Romi:VoicePlayback]", err);
    });
  }

  stopPlayback(): void {
    if (this.activeAudioEl) {
      this.activeAudioEl.pause();
      this.activeAudioEl.currentTime = 0;
      this.activeAudioEl = null;
    }
  }

  private startVadLoop(): void {
    if (!this.analyser) return;
    const data = new Uint8Array(this.analyser.frequencyBinCount);

    const tick = () => {
      if (this.closed || !this.analyser) return;
      this.analyser.getByteTimeDomainData(data);

      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = ((data[i] ?? 128) - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      this.callbacks.onAudioLevel(this.muted ? 0 : Math.min(1, rms * 5));

      const now = performance.now();
      if (!this.muted && rms > 0.045) {
        this.lastSpeechAt = now;
        // Barge-in: stop assistant audio immediately when user starts talking
        if (this.activeAudioEl) {
          this.stopPlayback();
          this.callbacks.onStateChange("listening");
        }
        if (
          this.provider === "sarvam-turn" &&
          this.mediaRecorder &&
          this.mediaRecorder.state === "inactive"
        ) {
          this.isRecordingSpeech = true;
          this.mediaRecorder.start();
        }
      } else if (
        this.provider === "sarvam-turn" &&
        this.isRecordingSpeech &&
        now - this.lastSpeechAt > 1100 &&
        this.mediaRecorder?.state === "recording"
      ) {
        this.isRecordingSpeech = false;
        this.mediaRecorder.stop();
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.mediaStream?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
  }

  stop(): void {
    this.closed = true;
    this.stopPlayback();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.callbacks.onAudioLevel(0);
    this.callbacks.onStateChange("idle");
  }
}
