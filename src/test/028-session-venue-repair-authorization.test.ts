/**
 * Spec 028 packet C — session prayer context is private session data.
 *
 * The caller-scoped sessions SELECT is the visibility authority (live RLS
 * admits public sessions, participants/invited viewers, hosts, and admins).
 * A cached context must never bypass that gate.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  visibleSession: null as Record<string, unknown> | null,
  visibilityError: null as { message: string } | null,
  serviceSession: {
    start_at: "2026-11-03T11:30:00.000Z",
    lat: 3.139,
    lng: 101.6869,
    venue_id: null,
    venue_name: "Restricted training ground",
    venue_address: null,
  } as Record<string, unknown> | null,
  serviceCalls: [] as string[],
  serviceError: null as { message: string } | null,
  serviceVenue: null as Record<string, unknown> | null,
  visibilityCalls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  compose: vi.fn(),
}));

function serviceBuilder(table: string) {
  const api: any = {
    select: (...args: unknown[]) => {
      state.serviceCalls.push(`${table}.select`);
      return api;
    },
    eq: (...args: unknown[]) => {
      state.serviceCalls.push(`${table}.eq`);
      return api;
    },
    maybeSingle: async () => ({
      data: table === "sessions" ? state.serviceSession : state.serviceVenue,
      error: table === "sessions" ? state.serviceError : null,
    }),
  };
  return api;
}

function callerDb(visibleSession = state.visibleSession, visibilityError = state.visibilityError) {
  return {
    from(table: string) {
      state.visibilityCalls.push({ table, method: "from", args: [] });
      const api: any = {
        select: (...args: unknown[]) => {
          state.visibilityCalls.push({ table, method: "select", args });
          return api;
        },
        eq: (...args: unknown[]) => {
          state.visibilityCalls.push({ table, method: "eq", args });
          return api;
        },
        maybeSingle: async () => ({ data: visibleSession, error: visibilityError }),
      };
      return api;
    },
  };
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: null,
      middleware: () => chain,
      inputValidator: (validator: (data: unknown) => unknown) => {
        chain.validator = validator;
        return chain;
      },
      handler: (handler: (args: { data: unknown; context: unknown }) => unknown) =>
        async (options: { data?: unknown; context?: unknown } = {}) => {
          const data = chain.validator ? chain.validator(options.data ?? {}) : options.data;
          return handler({ data, context: options.context ?? {} });
        },
    };
    return chain;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      state.serviceCalls.push(`${table}.from`);
      return serviceBuilder(table);
    },
  },
}));
vi.mock("@/lib/prayer-canonical.server", () => ({ composeCanonicalTimings: state.compose }));

const SESSION_UNAUTHORIZED = "11111111-1111-4111-8111-111111111111";
const SESSION_WARMED = "22222222-2222-4222-8222-222222222222";
const SESSION_READ_ERROR = "33333333-3333-4333-8333-333333333333";
const POSITIVE_SESSIONS = [
  "44444444-4444-4444-8444-444444444441",
  "44444444-4444-4444-8444-444444444442",
  "44444444-4444-4444-8444-444444444443",
  "44444444-4444-4444-8444-444444444444",
  "44444444-4444-4444-8444-444444444445",
  "44444444-4444-4444-8444-444444444446",
];

const SESSION_ROW = { id: "visible-session" };

async function call(sessionId: string, db = callerDb(), userId = "viewer-1") {
  const { getVenuePrayerContext } = await import("@/lib/rsvp.functions");
  return (getVenuePrayerContext as unknown as (options: unknown) => Promise<any>)({
    data: { session_id: sessionId },
    context: { supabase: db, userId },
  });
}

beforeEach(() => {
  state.visibleSession = SESSION_ROW;
  state.visibilityError = null;
  state.serviceSession = {
    start_at: "2026-11-03T11:30:00.000Z",
    lat: 3.139,
    lng: 101.6869,
    venue_id: null,
    venue_name: "Restricted training ground",
    venue_address: null,
  };
  state.serviceCalls = [];
  state.serviceError = null;
  state.serviceVenue = null;
  state.visibilityCalls = [];
  state.compose.mockReset();
  state.compose.mockImplementation(async ({ at }: { at: Date | string }) => {
    const date = new Date(at).toISOString().slice(0, 10);
    return {
      timings: { Fajr: "05:45", Dhuhr: "13:02", Asr: "16:15", Maghrib: "18:11", Isha: "20:15" },
      timezone: "Asia/Kuala_Lumpur",
      date,
      authority: { kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" },
      zoneAssignment: { method: "nearest-centroid", zone: { code: "WLY01", name: "Kuala Lumpur, Putrajaya" }, state: "KUL", stateGuarded: true },
      fetchedAt: Date.parse("2026-11-03T10:30:00.000Z"),
    };
  });
});

describe("getVenuePrayerContext session visibility", () => {
  it("passes through the source and approximate-zone metadata for a visible session", async () => {
    const out = await call("55555555-5555-4555-8555-555555555555", callerDb(SESSION_ROW));
    expect(out).toMatchObject({
      authority: { kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" },
      zone_assignment: { method: "nearest-centroid", zone: { code: "WLY01" } },
      fetched_at: Date.parse("2026-11-03T10:30:00.000Z"),
    });
  });
  it("does not return private prayer or venue data to a caller outside the session's RLS visibility", async () => {
    state.visibleSession = null;
    const out = await call(SESSION_UNAUTHORIZED);

    expect(out).not.toMatchObject({
      venue_name: "Restricted training ground",
      label: "Maghrib",
      time: "18:11",
    });
    expect(state.visibilityCalls.some((c) => c.table === "sessions")).toBe(true);
    expect(state.serviceCalls).toEqual([]);
    expect(state.compose).not.toHaveBeenCalled();
  });

  it("checks RLS visibility again before serving a warm session cache entry", async () => {
    const authorized = await call(SESSION_WARMED, callerDb(SESSION_ROW), "participant-1");
    expect(authorized.venue_name).toBe("Restricted training ground");
    expect(authorized.label).toBe("Maghrib");

    state.serviceCalls = [];
    state.visibilityCalls = [];
    const unauthorized = await call(SESSION_WARMED, callerDb(null), "unrelated-user");

    expect(unauthorized).not.toMatchObject({
      venue_name: "Restricted training ground",
      label: "Maghrib",
      time: "18:11",
    });
    expect(state.visibilityCalls.some((c) => c.table === "sessions")).toBe(true);
    expect(state.serviceCalls).toEqual([]);
  });

  it("refreshes countdowns and discards warm prayer context when venue or kickoff changes", async () => {
    const sessionId = "77777777-7777-4777-8777-777777777777";
    const initialNow = Date.parse("2026-11-03T10:14:00.000Z");
    const clock = vi.spyOn(Date, "now").mockReturnValue(initialNow);
    try {
      const first = await call(sessionId);
      expect(first.venue_name).toBe("Restricted training ground");
      expect(first.minutes_until_kickoff).toBe(76);
      const compositions = state.compose.mock.calls.length;

      clock.mockReturnValue(initialNow + 5 * 60_000);
      const warm = await call(sessionId);
      expect(warm.minutes_until_kickoff).toBe(71);
      expect(warm.matched_reminder_window).toBe("T-60m");
      expect(state.compose).toHaveBeenCalledTimes(compositions);

      state.serviceSession = {
        ...state.serviceSession,
        start_at: "2026-11-03T12:30:00.000Z",
        lat: 3.2,
        venue_name: "Updated venue",
      };
      const updated = await call(sessionId);
      expect(updated.venue_name).toBe("Updated venue");
      expect(updated.minutes_until_kickoff).toBe(131);
      expect(updated.label).toBe("Isha");
      expect(state.compose.mock.calls.length).toBeGreaterThan(compositions);
    } finally {
      clock.mockRestore();
    }
  });

  it("does not serve a warm venue after the authoritative session read fails", async () => {
    const sessionId = "88888888-8888-4888-8888-888888888888";
    expect((await call(sessionId)).venue_name).toBe("Restricted training ground");
    state.serviceError = { message: "database unavailable" };
    const result = await call(sessionId);
    expect(result).toMatchObject({ reason: "unavailable", access_verified: true, venue_name: null });
    expect(JSON.stringify(result)).not.toContain("database unavailable");
  });

  it("refreshes a warm context when the linked venue itself changes", async () => {
    const sessionId = "99999999-9999-4999-8999-999999999999";
    state.serviceSession = { ...state.serviceSession, lat: null, lng: null, venue_id: "venue-1" };
    state.serviceVenue = { name: "Original venue", lat: 3.1, lng: 101.6, city: "Kuala Lumpur" };
    expect((await call(sessionId)).venue_name).toBe("Original venue");
    state.serviceVenue = { name: "Updated linked venue", lat: 3.2, lng: 101.7, city: "Kuala Lumpur" };
    expect((await call(sessionId)).venue_name).toBe("Updated linked venue");
    expect(state.compose.mock.calls.at(-1)?.[0]).toMatchObject({ lat: 3.2, lng: 101.7 });
  });

  it("does not calculate prayer times for unset zero coordinates", async () => {
    state.serviceSession = { ...state.serviceSession, lat: 0, lng: 0 };
    const result = await call("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(result).toMatchObject({ reason: "no_coords", access_verified: true });
    expect(state.compose).not.toHaveBeenCalled();
  });

  it("fails closed on a caller-scoped session read error without exposing upstream details", async () => {
    state.visibilityError = { message: "private RLS diagnostic detail" };
    const out = await call(SESSION_READ_ERROR);

    expect(out).not.toMatchObject({ venue_name: "Restricted training ground", time: "18:11" });
    expect(JSON.stringify(out)).not.toContain("private RLS diagnostic detail");
    expect(state.serviceCalls).toEqual([]);
    expect(state.compose).not.toHaveBeenCalled();
  });

  it.each([
    ["public viewer", "public-viewer", POSITIVE_SESSIONS[0]],
    ["joined participant", "participant", POSITIVE_SESSIONS[1]],
    ["session invitee", "invitee", POSITIVE_SESSIONS[2]],
    ["access-request viewer", "requester", POSITIVE_SESSIONS[3]],
    ["session host", "host", POSITIVE_SESSIONS[4]],
    ["admin", "admin", POSITIVE_SESSIONS[5]],
  ])("allows the %s when caller RLS returns the session row", async (_label, userId, sessionId) => {
    const out = await call(sessionId, callerDb(SESSION_ROW), String(userId));

    expect(out).toMatchObject({
      venue_name: "Restricted training ground",
      label: "Maghrib",
      time: "18:11",
      before_kickoff: true,
    });
    expect(state.visibilityCalls.some((c) => c.table === "sessions")).toBe(true);
  });
});
