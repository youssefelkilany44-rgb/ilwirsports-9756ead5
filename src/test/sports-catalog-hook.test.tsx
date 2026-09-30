import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const fetchCatalog = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/sport-prefs.functions", () => ({ getSportsCatalog: fetchCatalog }));
import { useSportsCatalog } from "@/hooks/use-sports-catalog";
import { SPORTS_CATALOG_KEY, SPORTS_CATALOG_STALE_MS } from "@/lib/sports-catalog";
let qc: QueryClient;
const rows = [{ id: "football", name: "Football", slug: "football" }, { id: "rowing", name: "Rowing", slug: "rowing" }];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(1); });
beforeEach(() => {
  vi.useFakeTimers(); fetchCatalog.mockReset().mockResolvedValue({ sports: rows });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { cleanup(); qc.clear(); vi.useRealTimers(); });
describe("shared public sports observers", () => {
  it("shares one request across all/allowed consumers without narrowing the underlying catalogue", async () => {
    const { result } = renderHook(() => [useSportsCatalog(), useSportsCatalog({ allowedOnly: true })], { wrapper });
    await tick();
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
    expect(result.current[0].data).toEqual(rows);
    expect(result.current[1].data).toEqual([rows[0]]);
    expect(qc.getQueryData(SPORTS_CATALOG_KEY)).toEqual(rows);
    expect(qc.getQueryData(["my-sport-prefs"])).toBeUndefined();
  });
  it("reuses fresh navigation data but revalidates a stale mount", async () => {
    const first = renderHook(() => useSportsCatalog(), { wrapper }); await tick(); first.unmount();
    const second = renderHook(() => useSportsCatalog(), { wrapper }); await tick(); second.unmount();
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(SPORTS_CATALOG_STALE_MS + 1); });
    renderHook(() => useSportsCatalog(), { wrapper }); await tick();
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  });
  it("uses explicit invalidation and retains known data on refresh failure", async () => {
    const { result } = renderHook(() => ({ ...useSportsCatalog({ localErrors: true }) }), { wrapper }); await tick();
    fetchCatalog.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await qc.invalidateQueries({ queryKey: SPORTS_CATALOG_KEY }); }); await tick();
    expect(result.current.isError).toBe(true); expect(result.current.data).toEqual(rows);
    fetchCatalog.mockResolvedValueOnce({ sports: [] });
    await act(async () => { await result.current.refetch(); }); await tick();
    expect(result.current.isError).toBe(false); expect(result.current.data).toEqual([]);
  });
  it("never throws to the route error boundary when the catalogue fails on first load", async () => {
    fetchCatalog.mockRejectedValueOnce(new Error("Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY"));
    const { result } = renderHook(() => ({ ...useSportsCatalog({ allowedOnly: true }) }), { wrapper }); await tick();
    expect(result.current.isError).toBe(true);
    expect(result.current.data).toBeUndefined();
  });
  it("rejects malformed public data and never imports another query's private cache", async () => {
    qc.setQueryData(["my-sport-prefs", "actor-a"], { prefs: { favorite_sport_ids: ["private"] } });
    fetchCatalog.mockResolvedValueOnce({ sports: null, prefs: { secret: true } });
    const { result } = renderHook(() => ({ ...useSportsCatalog({ localErrors: true }) }), { wrapper }); await tick();
    expect(result.current.isError).toBe(true); expect(result.current.data).toBeUndefined();
    expect(qc.getQueryData(SPORTS_CATALOG_KEY)).toBeUndefined();
  });
});
