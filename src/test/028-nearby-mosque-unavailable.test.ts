import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  from: vi.fn(),
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: (value: unknown) => value,
      inputValidator(validator: (value: unknown) => unknown) {
        chain.validator = validator;
        return chain;
      },
      handler(handler: (args: any) => unknown) {
        return (args: any) => handler({ ...args, data: chain.validator(args?.data ?? {}) });
      },
    };
    return chain;
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from },
}));

const QUERY = { lat: 3.139, lng: 101.6869, radius_m: 3000, limit: 12 };
const NOW = new Date("2026-11-04T00:00:00.000Z");
const UNAVAILABLE_TTL_MS = 60 * 1000;
const EMPTY_RESULT_TTL_MS = 60 * 1000;

function response(elements: unknown[] = []) {
  const body = JSON.stringify({ elements });
  return {
    ok: true,
    status: 200,
    // The lookup reads the body as text first: a 200 with an HTML error page
    // must fail fast instead of burning the mirror's whole ceiling.
    text: async () => body,
    json: async () => ({ elements }),
  };
}

async function loadListNearbyMosques() {
  vi.resetModules();
  const { listNearbyMosques } = await import("@/lib/nearest-mosque.functions");
  return listNearbyMosques as any;
}

async function callListNearbyMosques(listNearbyMosques: any) {
  return callListNearbyMosquesWith(listNearbyMosques, QUERY);
}

async function callListNearbyMosquesWith(listNearbyMosques: any, data: unknown) {
  const pending = listNearbyMosques({ data });
  await vi.runAllTimersAsync();
  return pending;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockReset();
  mocks.from.mockReset().mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }),
    upsert: mocks.upsert,
  });
  mocks.maybeSingle.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.upsert.mockReset().mockResolvedValue({ data: null, error: null });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("nearby mosque provider failure cache truth", () => {
  it("marks provider failure unavailable, never persists it, and a refresh really retries", async () => {
    mocks.fetch.mockRejectedValue(new Error("Overpass unavailable"));
    const listNearbyMosques = await loadListNearbyMosques();

    const failed = await callListNearbyMosques(listNearbyMosques);

    expect(failed).toMatchObject({
      mosques: [],
      reason: "unavailable",
      cache_source: "overpass",
    });
    // A failure must NOT be written to the shared table: doing so made every
    // Retry (and every other worker) serve the same failure for minutes.
    expect(mocks.upsert).not.toHaveBeenCalled();

    const fetchCallsAfterFailure = mocks.fetch.mock.calls.length;
    const cached = await callListNearbyMosques(listNearbyMosques);
    expect(cached).toMatchObject({ reason: "unavailable", cache_source: "memory" });
    expect(mocks.fetch).toHaveBeenCalledTimes(fetchCallsAfterFailure);

    // `refresh: true` skips the 60s miss cache and reaches Overpass at once.
    mocks.fetch.mockRejectedValueOnce(new Error("Overpass still down"));
    await callListNearbyMosquesWith(listNearbyMosques, { ...QUERY, refresh: true });
    expect(mocks.fetch.mock.calls.length).toBeGreaterThan(fetchCallsAfterFailure);

    await vi.advanceTimersByTimeAsync(UNAVAILABLE_TTL_MS + 1);
    mocks.fetch.mockReset().mockResolvedValue(response());
    const recovered = await callListNearbyMosques(listNearbyMosques);

    expect(recovered).toMatchObject({ mosques: [], cache_source: "overpass" });
    expect(recovered).not.toHaveProperty("reason");
    // One successful round = the two fastest mirrors raced in parallel.
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ ttl_ms: EMPTY_RESULT_TTL_MS }),
      { onConflict: "cache_key" },
    );
    expect(mocks.upsert.mock.calls.at(-1)?.[0].payload).not.toHaveProperty("reason");
  });

  it("keeps a successful empty Overpass response distinct from provider failure", async () => {
    mocks.fetch.mockResolvedValue(response());
    const listNearbyMosques = await loadListNearbyMosques();

    const result = await callListNearbyMosques(listNearbyMosques);

    expect(result).toMatchObject({ mosques: [], cache_source: "overpass" });
    expect(result).not.toHaveProperty("reason");
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ ttl_ms: EMPTY_RESULT_TTL_MS }),
      { onConflict: "cache_key" },
    );
  });
});
