import { describe, expect, it } from "vitest";
import {
  buildSaathiSystemPrompt,
  detectEmergencyKeyword,
  sanitizePromptContext,
} from "@/lib/ai/prompt";

describe("Saathi prompt & deterministic SOS router", () => {
  it("intercepts English, Hinglish, and Marathi emergency keywords deterministically", () => {
    expect(detectEmergencyKeyword("Please help me right now")?.emergencyNumber).toBe("112");
    expect(detectEmergencyKeyword("bachao bhai")?.sosRoute).toBe("/safety");
    expect(detectEmergencyKeyword("मदद चाहिए")?.matched).toBe(true);
    expect(detectEmergencyKeyword("Where is Shaniwar Wada?")).toBeNull();
  });

  it("strips all PII and keeps only allowed non-PII session context", () => {
    const raw = {
      firstName: "Aarav",
      preferredLanguage: "mr" as const,
      coarseLocation: { lat: 18.5204123, lng: 73.8567891, area: "Deccan" },
      activeTrip: true,
      pan: "ABCDE1234F",
      email: "aarav@example.com",
      phone: "+919876543210",
    } as unknown as Parameters<typeof sanitizePromptContext>[0];

    const sanitized = sanitizePromptContext(raw);
    expect(sanitized.firstName).toBe("Aarav");
    expect(sanitized.preferredLanguage).toBe("mr");
    expect((sanitized as Record<string, unknown>).pan).toBeUndefined();
    expect((sanitized as Record<string, unknown>).email).toBeUndefined();
    expect((sanitized as Record<string, unknown>).phone).toBeUndefined();

    const prompt = buildSaathiSystemPrompt(raw);
    expect(prompt).not.toContain("ABCDE1234F");
    expect(prompt).not.toContain("aarav@example.com");
    expect(prompt).not.toContain("9876543210");
  });
});
