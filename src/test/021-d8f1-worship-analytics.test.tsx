// D8-F1 — worship analytics: `nearest_mosque_load` must not carry distance_m.
// Distance-to-nearest-mosque is a religious-practice signal, so the spec allows
// zero worship analytics. The event itself (an outcome/latency signal) stayed;
// only the practice payload was removed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const impls = vi.hoisted(() => ({
  prayer: null as null | ((args: any) => unknown),
  mosque: null as null | ((args: any) => unknown),
}));

// Route by arg shape: prayer takes { session_id }, mosque takes { lat, lng }.
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => async (args: any) => {
    if (args?.data && "session_id" in args.data) return impls.prayer?.(args);
    return impls.mosque?.(args);
  },
}));
// The component only needs these for the `useServerFn` argument (now stubbed).
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: {} }));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: {} }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: vi.fn(async () => ({ error: null })) }) },
}));
vi.mock("@/lib/current-user", () => ({ currentUserId: async () => null }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: { getState: () => ({ authConfirmed: true, actorRevision: 0, user: null }) },
}));

import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import {
  __getPendingAnalyticsForTests,
  __resetAnalyticsBufferForTests,
  getAnalyticsBuffer,
  track,
} from "@/lib/analytics";
import { ANALYTICS_EVENTS } from "@/lib/analytics-registry";

const ROOT = join(__dirname, "..", "..");
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

function mosqueHit() {
  return {
    found: true,
    name: "Masjid Negeri",
    distance_m: 420,
    address: "Jalan Masjid",
    osm_url: "https://osm.example/node/1",
    overpass_latency_ms: 88,
    cache_source: "memory",
  };
}

async function renderCard() {
  const view = render(
    <PlayerPrayerCard sessionId={SESSION_ID} lat={3.14} lng={101.69} />,
  );
  await waitFor(() => {
    expect(
      getAnalyticsBuffer().some((e) => e.name === "nearest_mosque_load"),
    ).toBe(true);
  });
  return view;
}

function mosqueEvents() {
  return getAnalyticsBuffer().filter((e) => e.name === "nearest_mosque_load");
}

describe("D8-F1: nearest_mosque_load never carries distance_m", () => {
  beforeEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", `/sessions/${SESSION_ID}`);
    impls.prayer = async () => ({ before_kickoff: null, reason: "none" });
    impls.mosque = async () => mosqueHit();
  });
  afterEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", "/");
    cleanup();
  });

  it("success path (hit) emits no distance_m key", async () => {
    await renderCard();
    const evt = mosqueEvents().at(-1)!;
    expect(evt.props).toBeDefined();
    expect(Object.keys(evt.props as Record<string, unknown>)).not.toContain("distance_m");
    expect((evt.props as any).outcome).toBe("hit");
  });

  it("error path (rejected promise) emits no distance_m key", async () => {
    impls.mosque = async () => {
      throw new Error("overpass down");
    };
    await renderCard();
    const evt = mosqueEvents().at(-1)!;
    expect((evt.props as any).outcome).toBe("error");
    expect(Object.keys(evt.props as Record<string, unknown>)).not.toContain("distance_m");
  });

  it("error path (found:false / unavailable) emits no distance_m key", async () => {
    impls.mosque = async () => ({ found: false, reason: "unavailable" });
    await renderCard();
    const evt = mosqueEvents().at(-1)!;
    expect((evt.props as any).outcome).toBe("error");
    expect(Object.keys(evt.props as Record<string, unknown>)).not.toContain("distance_m");
  });

  it("the component never passes distance_m to any track() call", () => {
    const src = readFileSync(join(ROOT, "src/components/sessions/PlayerPrayerCard.tsx"), "utf8");
    // Every nearest_mosque_* payload is a literal object in this file; none may
    // mention distance_m. (The distance is still rendered in the UI — only the
    // analytics payload is banned.)
    const payloads = src.match(/track\("nearest_mosque[\s\S]*?\}\)/g) ?? [];
    expect(payloads.length).toBeGreaterThanOrEqual(2);
    for (const p of payloads) {
      // Strip `//` comments first — a comment may legitimately explain why the
      // key was removed; only a real object key is a violation.
      const code = p.replace(/\/\/[^\n]*/g, "");
      expect(code).not.toMatch(/\bdistance_m\s*:/);
    }
  });

  it("the registry no longer requires distance_m", () => {
    expect(ANALYTICS_EVENTS.nearest_mosque_load.required).not.toContain("distance_m");
  });
});

describe("D8-F1: worship-practice names never reach the analytics DB", () => {
  const WORSHIP_NAME = /prayer|salah|quran|worship|deen|qibla/;
  // The names PlayerPrayerCard emits.
  const EMITTED = [
    "prayer_context_load",
    "prayer_context_retry",
    "nearest_mosque_load",
    "nearest_mosque_retry",
  ];

  beforeEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", `/sessions/${SESSION_ID}`);
  });
  afterEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", "/");
  });

  it("every emitted name is real (control: the list is not stale)", () => {
    const src = readFileSync(join(ROOT, "src/components/sessions/PlayerPrayerCard.tsx"), "utf8");
    for (const name of EMITTED) expect(src).toContain(`"${name}"`);
  });

  it("property: no worship-practice name is buffered or queued for insert", () => {
    for (const name of EMITTED) {
      if (!WORSHIP_NAME.test(name)) continue;
      track(name, { session_id: SESSION_ID, outcome: "hit" });
    }
    expect(getAnalyticsBuffer()).toEqual([]);
    expect(__getPendingAnalyticsForTests()).toEqual([]);
  });

  it("property: the mosque outcome events that DO persist carry no practice payload", () => {
    // nearest_mosque_* is persisted deliberately (outcome + latency only). It is
    // not classified as worship by the shipped guard, so assert the payload
    // instead of the name: no key may describe a worship practice.
    const PRACTICE_KEY = /distance|prayer|salah|qibla|deen|mosque_name|religio/i;
    for (const name of EMITTED) {
      if (WORSHIP_NAME.test(name)) continue;
      track(name, {
        session_id: SESSION_ID,
        outcome: "hit",
        overpass_latency_ms: 88,
        cache_source: "memory",
        render_latency_ms: 4,
      });
    }
    const queued = __getPendingAnalyticsForTests();
    expect(queued.length).toBeGreaterThan(0);
    for (const row of queued) {
      for (const key of Object.keys(row.props)) {
        expect(key, `${row.name}.${key}`).not.toMatch(PRACTICE_KEY);
      }
    }
  });
});
