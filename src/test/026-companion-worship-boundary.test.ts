/**
 * 026 T045 — worship telemetry boundary (MSG-FR-15 / PRD 12).
 *
 * Worship use is free and private. Two things must never leave a worship
 * screen: the fact that the player was on one, and the prayer-shaped detail
 * of what they were doing there. `logCompanion` stamped the raw pathname on
 * every event and `reportWalkthroughEvent` did the same, so the payload was
 * already wrong even though nothing consumed it yet.
 *
 * The negative control at the end is the one that matters: a payload key
 * named `prayer_logs` must be *dropped*, not merely ignored by a caller.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const reported: Array<{ route?: string | null; context?: Record<string, unknown> }> = [];

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: vi.fn(async (p: any) => {
    reported.push({ route: p.route, context: p.context });
  }),
}));

import {
  isWorshipPath,
  redactRoute,
  stripWorshipFields,
  WORSHIP_PREFIXES,
} from "@/lib/privacy/worship-boundary";

function setPath(path: string) {
  window.history.pushState({}, "", path);
}

beforeEach(() => {
  reported.length = 0;
  setPath("/");
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("026 T045 — the boundary knows what a worship path is", () => {
  it.each(["/deen", "/deen/prayer", "/deen/", "/worship", "/prayer-times", "/qibla"])(
    "treats %s as worship",
    (p) => {
      expect(isWorshipPath(p)).toBe(true);
    },
  );

  it.each(["/", "/sessions", "/sessions/abc", "/store", "/profile", "/deep/walkthrough/x"])(
    "leaves %s alone",
    (p) => {
      expect(isWorshipPath(p)).toBe(false);
    },
  );

  it("is not fooled by a lookalike segment", () => {
    // A prefix match on the raw string would redact a route that merely
    // starts with the same letters.
    expect(isWorshipPath("/deenx")).toBe(false);
    expect(isWorshipPath("/sessions/deen")).toBe(false);
  });

  it("declares at least one prefix and every prefix is rooted", () => {
    expect(WORSHIP_PREFIXES.length).toBeGreaterThan(0);
    for (const p of WORSHIP_PREFIXES) expect(p.startsWith("/")).toBe(true);
  });
});

describe("026 T045 — redaction is a value, not a comment", () => {
  it("returns null for a worship route and the path otherwise", () => {
    expect(redactRoute("/deen")).toBe(null);
    expect(redactRoute("/deen/prayer")).toBe(null);
    expect(redactRoute("/sessions/abc")).toBe("/sessions/abc");
  });

  it("passes null through", () => {
    expect(redactRoute(null)).toBe(null);
    expect(redactRoute(undefined)).toBe(null);
  });

  it("drops worship-shaped keys at any depth and keeps the rest", () => {
    const cleaned = stripWorshipFields({
      event: "pill_open",
      sessionId: "s-1",
      prayer_logs: [{ salah: "maghrib" }],
      nested: { qiblaBearing: 292, city: "Kuala Lumpur" },
      list: [{ deenMode: true, id: 1 }],
    }) as Record<string, any>;

    expect(cleaned.event).toBe("pill_open");
    expect(cleaned.sessionId).toBe("s-1");
    expect(cleaned).not.toHaveProperty("prayer_logs");
    expect(cleaned.nested).toEqual({ city: "Kuala Lumpur" });
    expect(cleaned.list).toEqual([{ id: 1 }]);
  });

  it("does not mutate its input", () => {
    const input = { prayer_logs: [1], keep: true };
    stripWorshipFields(input);
    expect(input.prayer_logs).toEqual([1]);
  });
});

describe("026 T045 — logCompanion stops carrying worship", () => {
  it("emits no route and no prayer detail on /deen", async () => {
    setPath("/deen");
    const { logCompanion } = await import("@/components/ask-ilwir/FloatingAskPill");

    const seen: any[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener("ilwir:companion-telemetry", listener);
    logCompanion("pill_open", { prayer_logs: [{ salah: "maghrib" }], mode: "deen" });
    window.removeEventListener("ilwir:companion-telemetry", listener);

    expect(seen).toHaveLength(1);
    expect(seen[0].route).toBe(null);
    // Not "prayer_logs was filtered out" — the whole detail is gone. Key
    // filtering cannot see a worship value behind a generic key
    // (`mode: "deen"`), so on a worship surface there is no detail at all.
    expect(seen[0].details).toBeUndefined();
    expect(seen[0].event).toBe("pill_open");
  });

  it("still carries the route and the detail everywhere else", async () => {
    setPath("/sessions/abc");
    const { logCompanion } = await import("@/components/ask-ilwir/FloatingAskPill");

    const seen: any[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener("ilwir:companion-telemetry", listener);
    logCompanion("pill_open", { sessionId: "abc" });
    window.removeEventListener("ilwir:companion-telemetry", listener);

    expect(seen[0].route).toBe("/sessions/abc");
    expect(seen[0].details).toEqual({ sessionId: "abc" });
  });
});

describe("026 T045 — the walkthrough reporter honours the same boundary", () => {
  it("reports no route from a worship page", async () => {
    setPath("/deen");
    const { reportWalkthroughEvent } = await import("@/lib/ask-ilwir/walkthrough-telemetry");
    reportWalkthroughEvent({ event: "cta_click", id: "find_mosque" });
    await Promise.resolve();
    expect(reported).toHaveLength(1);
    expect(reported[0].route).toBe(null);
  });

  it("keeps the route on a normal page", async () => {
    setPath("/sessions/abc");
    const { reportWalkthroughEvent } = await import("@/lib/ask-ilwir/walkthrough-telemetry");
    reportWalkthroughEvent({ event: "cta_click", id: "join_session" });
    await Promise.resolve();
    expect(reported[0].route).toBe("/sessions/abc");
  });

  it("strips a worship-shaped extra even when the page is not worship", async () => {
    setPath("/sessions/abc");
    const { reportWalkthroughEvent } = await import("@/lib/ask-ilwir/walkthrough-telemetry");
    reportWalkthroughEvent({
      event: "cta_click",
      id: "join_session",
      extra: { prayer_logs: [{ salah: "isha" }], target: "session" },
    });
    await Promise.resolve();
    expect(reported[0].context).not.toHaveProperty("prayer_logs");
    expect(reported[0].context).toMatchObject({ id: "join_session", target: "session" });
  });
});
