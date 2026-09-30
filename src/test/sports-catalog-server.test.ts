import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), order: vi.fn(), read: vi.fn(), privateRead: vi.fn(), actor: "actor-a" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: state.from } }));
process.env.SUPABASE_URL ??= "https://example.supabase.co"; process.env.SUPABASE_PUBLISHABLE_KEY ??= "anon";
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain: any = { handler: (fn: unknown) => fn, middleware: () => chain, inputValidator: () => chain };
  return chain;
} }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => ({ headers: { get: () => `Bearer ${state.actor}` } }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({
  auth: { getClaims: async (token: string) => ({ data: { claims: { sub: token } } }) },
  // Public sports catalogue now reads with the publishable key (no service role).
  from: (table: string) => table === "sports"
    ? state.from(table)
    : ({ select: () => ({ eq: (_field: string, actor: string) => ({ maybeSingle: () => state.privateRead(actor) }) }) }),
}) }));
import { readPublicSportsCatalog, invalidatePublicSportsCatalog } from "@/lib/sports-catalog.server";
import { getMySportPrefs, getSportsCatalog } from "@/lib/sport-prefs.functions";
import { clearEdgeCache, EDGE_CACHE_TTL_MS } from "@/lib/edge-cache";
const rows = [{ id: "football", name: "Football", slug: "football" }];
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-09-26T00:00:00Z"));
  invalidatePublicSportsCatalog(); clearEdgeCache();
  state.from.mockReset().mockReturnValue({ select: state.select });
  state.select.mockReset().mockReturnValue({ order: state.order });
  state.order.mockReset().mockReturnValue({ abortSignal: state.read });
  state.read.mockReset().mockResolvedValue({ data: rows, error: null });
  state.privateRead.mockReset().mockImplementation(async (actor: string) => ({ data: { favorite_sport_ids: [actor], skill_level: "any", preferred_distance_km: 15, preferred_time_bands: ["evening"], barakah_mode: false }, error: null }));
  state.actor = "actor-a";
});
afterEach(() => { invalidatePublicSportsCatalog(); clearEdgeCache(); vi.useRealTimers(); });

describe("public sports reference cache", () => {
  it("shares public catalogue reads with both actors but never caches their private preferences globally", async () => {
    expect(await (getSportsCatalog as any)()).toEqual({ sports: rows });
    expect(await (getMySportPrefs as any)()).toMatchObject({ actorId: "actor-a", prefs: { favorite_sport_ids: ["actor-a"] }, sports: rows });
    state.actor = "actor-b";
    expect(await (getMySportPrefs as any)()).toMatchObject({ actorId: "actor-b", prefs: { favorite_sport_ids: ["actor-b"] }, sports: rows });
    expect(state.from).toHaveBeenCalledTimes(1);
    expect(state.privateRead.mock.calls).toEqual([["actor-a"], ["actor-b"]]);
    expect(await readPublicSportsCatalog()).toEqual(rows);
  });
  it("coalesces ten concurrent reads, caches only allowed fields and protects cached objects", async () => {
    state.read.mockResolvedValue({ data: [{ ...rows[0], user_id: "private", provenance: "private" }], error: null });
    const results = await Promise.all(Array.from({ length: 10 }, () => readPublicSportsCatalog()));
    expect(state.from).toHaveBeenCalledTimes(1);
    expect(state.from).toHaveBeenCalledWith("sports");
    expect(state.select).toHaveBeenCalledWith("id,name,slug");
    expect(state.order).toHaveBeenCalledWith("name", { ascending: true });
    expect(results.every(result => JSON.stringify(result) === JSON.stringify(rows))).toBe(true);
    results[0][0].name = "changed by a consumer";
    expect(await readPublicSportsCatalog()).toEqual(rows);
    expect(results[1]).toEqual(rows);
    expect(state.from).toHaveBeenCalledTimes(1);
  });
  it("expires after the shared edge TTL, not on each guest/member caller", async () => {
    await readPublicSportsCatalog();
    vi.advanceTimersByTime(EDGE_CACHE_TTL_MS - 1);
    await readPublicSportsCatalog(); expect(state.from).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await readPublicSportsCatalog(); expect(state.from).toHaveBeenCalledTimes(2);
  });
  it("caches genuine empty catalogues", async () => {
    state.read.mockResolvedValue({ data: [], error: null });
    expect(await readPublicSportsCatalog()).toEqual([]);
    expect(await readPublicSportsCatalog()).toEqual([]);
    expect(state.from).toHaveBeenCalledTimes(1);
  });
  it.each([
    { data: null, error: { code: "42501" } },
    { data: null, error: null },
    { data: [{ id: "invalid" }], error: null },
  ])("never caches denied or malformed responses as empty success", async (result) => {
    state.read.mockResolvedValueOnce(result);
    await expect(readPublicSportsCatalog()).rejects.toThrow("Sports are unavailable");
    expect(await readPublicSportsCatalog()).toEqual(rows);
    expect(state.from).toHaveBeenCalledTimes(2);
  });
  it("explicit invalidation drops cached results and rejects a stale in-flight generation", async () => {
    let finishOld!: (value: unknown) => void;
    state.read.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const old = readPublicSportsCatalog();
    const rejected = expect(old).rejects.toThrow("Sports changed while loading");
    invalidatePublicSportsCatalog();
    const fresh = [{ id: "new", name: "Tennis", slug: "tennis" }];
    state.read.mockResolvedValueOnce({ data: fresh, error: null });
    expect(await readPublicSportsCatalog()).toEqual(fresh);
    finishOld({ data: rows, error: null }); await rejected;
    expect(await readPublicSportsCatalog()).toEqual(fresh);
    expect(state.from).toHaveBeenCalledTimes(2);
    invalidatePublicSportsCatalog();
    expect(await readPublicSportsCatalog()).toEqual(rows);
    expect(state.from).toHaveBeenCalledTimes(3);
  });
});
