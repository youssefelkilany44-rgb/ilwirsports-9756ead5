/**
 * Session-upgrade Step 3 — Overpass mirror race.
 *
 * The previous implementation walked mirrors sequentially with an 8 s ceiling
 * and exponential backoff, so a single slow mirror could hold the lookup for
 * ~27 s. These tests pin the new contract: the two fastest mirrors are asked
 * at once, the loser is aborted, and only a double failure costs a second
 * window on the last mirror.
 */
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
const MOSQUE = {
  type: "node",
  id: 4242,
  lat: 3.141,
  lon: 101.69,
  tags: { name: "Masjid Test" },
};

function response(elements: unknown[] = []) {
  return { ok: true, status: 200, json: async () => ({ elements }) };
}

async function loadListNearbyMosques() {
  vi.resetModules();
  const { listNearbyMosques } = await import("@/lib/nearest-mosque.functions");
  return listNearbyMosques as any;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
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

describe("Overpass mirror race", () => {
  it("asks both fast mirrors at once and aborts the loser", async () => {
    const signals: AbortSignal[] = [];
    let resolvePrimary!: (value: unknown) => void;
    const primary = new Promise((resolve) => {
      resolvePrimary = resolve;
    });

    mocks.fetch.mockImplementation((url: string, init: any) => {
      signals.push(init.signal);
      // Primary answers; the secondary hangs forever unless aborted.
      if (url.includes("overpass-api.de")) return primary;
      return new Promise(() => {});
    });

    const listNearbyMosques = await loadListNearbyMosques();
    const pending = listNearbyMosques({ data: QUERY });
    await vi.advanceTimersByTimeAsync(0);

    // Both mirrors must be in flight in the same round — not one after another.
    expect(mocks.fetch).toHaveBeenCalledTimes(2);

    resolvePrimary(response([MOSQUE]));
    const result = await pending;

    expect(result.mosques).toHaveLength(1);
    expect(result.mosques[0]).toMatchObject({ name: "Masjid Test" });
    // The slower mirror is cancelled instead of being left to burn a socket.
    expect(signals[1]?.aborted).toBe(true);
    // A successful race never spends the third mirror.
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("uses the last mirror only after both fast mirrors fail", async () => {
    mocks.fetch.mockImplementation((url: string) => {
      if (url.includes("private.coffee")) return Promise.resolve(response([MOSQUE]));
      return Promise.reject(new Error("overpass down"));
    });

    const listNearbyMosques = await loadListNearbyMosques();
    const pending = listNearbyMosques({ data: QUERY });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(result.mosques).toHaveLength(1);
    expect(result.reason).toBeUndefined();
  });

  it("bounds a hung mirror instead of waiting forever", async () => {
    // Every mirror accepts the connection and never answers; only the abort
    // timer can end the wait.
    mocks.fetch.mockImplementation((_url: string, init: any) => {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    });

    const listNearbyMosques = await loadListNearbyMosques();
    const pending = listNearbyMosques({ data: QUERY });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result).toMatchObject({ mosques: [], reason: "unavailable" });
    // Two raced mirrors plus the final one; nothing was persisted.
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
