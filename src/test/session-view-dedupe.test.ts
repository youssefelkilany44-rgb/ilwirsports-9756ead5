import { beforeEach, describe, expect, it } from "vitest";
import {
  SESSION_VIEW_DEDUPE_MAX_ENTRIES,
  SESSION_VIEW_DEDUPE_WINDOW_MS,
  __resetSessionViewDedupeForTests,
  claimSessionView,
} from "@/lib/session-view-dedupe";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  __resetSessionViewDedupeForTests();
});

describe("session view dedupe", () => {
  it("records the first view and collapses repeats inside the window", () => {
    const t0 = 1_800_000_000_000;
    expect(claimSessionView(VIEWER, SESSION, t0)).toBe(true);
    expect(claimSessionView(VIEWER, SESSION, t0 + 60_000)).toBe(false);
    expect(claimSessionView(VIEWER, SESSION, t0 + SESSION_VIEW_DEDUPE_WINDOW_MS - 1)).toBe(false);
  });

  it("records again once the window has passed", () => {
    const t0 = 1_800_000_000_000;
    expect(claimSessionView(VIEWER, SESSION, t0)).toBe(true);
    expect(claimSessionView(VIEWER, SESSION, t0 + SESSION_VIEW_DEDUPE_WINDOW_MS)).toBe(true);
  });

  it("scopes keys per viewer and per session", () => {
    const t0 = 1_800_000_000_000;
    expect(claimSessionView(VIEWER, SESSION, t0)).toBe(true);
    expect(claimSessionView("33333333-3333-4333-8333-333333333333", SESSION, t0)).toBe(true);
    expect(claimSessionView(VIEWER, "44444444-4444-4444-8444-444444444444", t0)).toBe(true);
  });

  it("stays bounded under many distinct viewer/session pairs", () => {
    const t0 = 1_800_000_000_000;
    for (let i = 0; i < SESSION_VIEW_DEDUPE_MAX_ENTRIES + 10; i += 1) {
      claimSessionView(`viewer-${i}`, SESSION, t0 + i);
    }
    // The oldest entry was evicted, so it can be claimed again; a recent one
    // is still deduped.
    expect(claimSessionView("viewer-0", SESSION, t0 + SESSION_VIEW_DEDUPE_MAX_ENTRIES + 11)).toBe(true);
    expect(
      claimSessionView(
        `viewer-${SESSION_VIEW_DEDUPE_MAX_ENTRIES + 9}`,
        SESSION,
        t0 + SESSION_VIEW_DEDUPE_MAX_ENTRIES + 12,
      ),
    ).toBe(false);
  });
});
