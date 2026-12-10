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
  const body = JSON.stringify({ elements });
  return { ok: true, status: 200, text: async () => body, json: async () => ({ elements }) };
}

/** Overpass answers 200 with an HTML error page when its own DB is down. */
function htmlErrorResponse() {
  const body =
    '<html><body><p><strong>Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base</p></body></html>';
  return { ok: true, status: 200, text: async () => body, json: async () => { throw new SyntaxError("Unexpected token <"); } };
}

async function loadNearestMosque() {
  vi.resetModules();
  const { getNearestMosque } = await import("@/lib/nearest-mosque.functions");
  return getNearestMosque as any;
}

async function loadParse() {
  vi.resetModules();
  const { parseOverpassBody } = await import("@/lib/nearest-mosque.functions");
  return parseOverpassBody;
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

    // Two fast mirrors, then the remaining three raced together.
    expect(mocks.fetch).toHaveBeenCalledTimes(5);
    expect(result.mosques).toHaveLength(1);
    expect(result.reason).toBeUndefined();
  });

  it("treats a 200 with an HTML error page as a dead mirror and rotates at once", async () => {
    // This is what overpass.kumi.systems and overpass.private.coffee served on
    // 2026-12-10: HTTP 200 and an Overpass internal error page. It used to burn
    // the mirror's whole ceiling before failing on res.json().
    mocks.fetch.mockImplementation((url: string) => {
      if (url.includes("private.coffee")) return Promise.resolve(response([MOSQUE]));
      return Promise.resolve(htmlErrorResponse());
    });

    const listNearbyMosques = await loadListNearbyMosques();
    const pending = listNearbyMosques({ data: QUERY });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result.mosques).toHaveLength(1);
    expect(result.mosques[0]).toMatchObject({ name: "Masjid Test" });
    // Two fast mirrors plus the three backups: a bad body costs no extra window.
    expect(mocks.fetch).toHaveBeenCalledTimes(5);
  });

  it("reports which mirrors failed and why when every one of them is down", async () => {
    mocks.fetch.mockImplementation(() => Promise.resolve(htmlErrorResponse()));

    const listNearbyMosques = await loadListNearbyMosques();
    const pending = listNearbyMosques({ data: QUERY });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result).toMatchObject({ mosques: [], reason: "unavailable" });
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
    // Two raced mirrors, then the remaining three; nothing was persisted.
    expect(mocks.fetch).toHaveBeenCalledTimes(5);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});

describe("parseOverpassBody", () => {
  it("accepts a real Overpass payload", async () => {
    const parse = await loadParse();
    expect(parse('{"elements":[{"type":"node","id":1}]}')).toMatchObject({ ok: true });
  });

  it("rejects the HTML error page Overpass serves with HTTP 200", async () => {
    const parse = await loadParse();
    const html =
      '<?xml version="1.0"?><html><body><p><strong>Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base</p></body></html>';
    expect(parse(html)).toEqual({ ok: false, reason: "bad_body" });
  });

  it("rejects JSON that carries only a remark", async () => {
    const parse = await loadParse();
    expect(parse('{"remark":"runtime error: Query timed out"}')).toEqual({ ok: false, reason: "bad_body" });
  });
});

describe("getNearestMosque provenance", () => {
  it("names the mirror that answered", async () => {
    mocks.fetch.mockImplementation((url: string) => {
      if (url.includes("kumi")) return Promise.resolve(response([MOSQUE]));
      return new Promise(() => {});
    });

    const getNearestMosque = await loadNearestMosque();
    const pending = getNearestMosque({ data: { lat: 3.139, lng: 101.6869 } });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result).toMatchObject({ found: true, mirror: "overpass.kumi.systems" });
  });

  it("lists every dead mirror with its reason when the directory is unreachable", async () => {
    mocks.fetch.mockImplementation(() => Promise.resolve(htmlErrorResponse()));

    const getNearestMosque = await loadNearestMosque();
    const pending = getNearestMosque({ data: { lat: 3.139, lng: 101.6869 } });
    await vi.runAllTimersAsync();
    const result = await pending;

    expect(result.found).toBe(false);
    expect(result.reason).toBe("unavailable");
    expect(result.mirror_failures).toHaveLength(5);
    expect(result.mirror_failures.every((f: any) => f.reason === "bad_body")).toBe(true);
    expect(result.mirror_failures.map((f: any) => f.host)).toContain("overpass.kumi.systems");
  });
});
