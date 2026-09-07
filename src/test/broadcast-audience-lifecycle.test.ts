import { describe, it, expect } from "vitest";
import {
  canTransitionCampaign,
  isTerminalCampaignStatus,
  validateBroadcastAudience,
  type CampaignStatus,
} from "@/lib/broadcast-lifecycle";

describe("validateBroadcastAudience — no blank mass blast", () => {
  it("accepts an explicit everyone audience", () => {
    expect(validateBroadcastAudience({ everyone: true })).toEqual({ ok: true });
  });

  it("accepts onboarded-only, role, and sport selectors", () => {
    expect(validateBroadcastAudience({ onboardedOnly: true })).toEqual({ ok: true });
    expect(validateBroadcastAudience({ roles: ["host"] })).toEqual({ ok: true });
    expect(
      validateBroadcastAudience({ sportIds: ["123e4567-e89b-12d3-a456-426614174000"] }),
    ).toEqual({ ok: true });
  });

  it("rejects the empty filter object that would target every profile", () => {
    const res = validateBroadcastAudience({});
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/audience/i);
  });

  it("rejects empty arrays and explicit false flags", () => {
    expect(validateBroadcastAudience({ roles: [], sportIds: [] }).ok).toBe(false);
    expect(
      validateBroadcastAudience({ everyone: false, onboardedOnly: false }).ok,
    ).toBe(false);
  });
});

describe("campaign status machine — draft → queued → sending → sent|failed", () => {
  it("walks the happy path", () => {
    expect(canTransitionCampaign("draft", "queued")).toBe(true);
    expect(canTransitionCampaign("queued", "sending")).toBe(true);
    expect(canTransitionCampaign("sending", "sent")).toBe(true);
  });

  it("marks send failures without losing the row", () => {
    expect(canTransitionCampaign("sending", "failed")).toBe(true);
  });

  it("cancels any non-terminal campaign", () => {
    for (const from of ["draft", "queued", "sending"] as CampaignStatus[]) {
      expect(canTransitionCampaign(from, "cancelled")).toBe(true);
    }
  });

  it("never leaves a terminal state — a finished campaign is history", () => {
    const terminals: CampaignStatus[] = ["sent", "failed", "cancelled"];
    const all: CampaignStatus[] = ["draft", "queued", "sending", "sent", "failed", "cancelled"];
    for (const from of terminals) {
      expect(isTerminalCampaignStatus(from)).toBe(true);
      for (const to of all) {
        expect(canTransitionCampaign(from, to)).toBe(false);
      }
    }
  });

  it("rejects skips and backward moves", () => {
    expect(canTransitionCampaign("draft", "sending")).toBe(false);
    expect(canTransitionCampaign("draft", "sent")).toBe(false);
    expect(canTransitionCampaign("queued", "sent")).toBe(false);
    expect(canTransitionCampaign("sending", "queued")).toBe(false);
    expect(canTransitionCampaign("draft", "draft")).toBe(false);
  });
});
