/**
 * Walkthrough guide dictionary tests:
 *  - Every WalkthroughId (registry + friendly aliases) resolves.
 *  - Unknown ids return null.
 *  - Locale fallback: unknown locale → English text.
 *  - Localized dictionaries retain EN steps/destination when omitted.
 */
import { describe, it, expect } from "vitest";
import {
  getGuide,
  isWalkthroughId,
  WALKTHROUGH_IDS,
} from "@/lib/ask-ilwir/walkthrough-guides";

describe("walkthrough guides", () => {
  it("every id resolves in English", () => {
    for (const id of WALKTHROUGH_IDS) {
      const g = getGuide(id, "en");
      expect(g).not.toBeNull();
      expect(g!.title.length).toBeGreaterThan(0);
      expect(g!.steps.length).toBeGreaterThan(0);
      expect(g!.destination.to.startsWith("/")).toBe(true);
    }
  });

  it("returns null for unknown ids", () => {
    expect(getGuide("nope")).toBeNull();
    expect(isWalkthroughId("nope")).toBe(false);
  });

  it("aliases resolve independently", () => {
    for (const alias of ["sessions", "profile", "deen", "store"] as const) {
      expect(getGuide(alias, "en")).not.toBeNull();
    }
  });

  it("localizes title but keeps EN steps when translation omits them", () => {
    const enSessions = getGuide("sessions", "en")!;
    const msSessions = getGuide("sessions", "ms")!;
    expect(msSessions.title).not.toBe(enSessions.title);
    expect(msSessions.steps).toEqual(enSessions.steps); // fallback
    expect(msSessions.destination.to).toBe(enSessions.destination.to);
  });

  it("covers all 7 supported locales", () => {
    for (const loc of ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const) {
      const g = getGuide("create_session", loc);
      expect(g?.title.length).toBeGreaterThan(0);
    }
  });

  it("falls back to English for unknown locale", () => {
    // @ts-expect-error runtime fallback
    const g = getGuide("create_session", "zz");
    expect(g?.title).toBe(getGuide("create_session", "en")!.title);
  });
});
