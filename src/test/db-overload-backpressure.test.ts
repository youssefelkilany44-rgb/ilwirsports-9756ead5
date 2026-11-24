// @vitest-environment happy-dom
/**
 * DB-overload backpressure: the client must not multiply load on an
 * overloaded Supabase instance.
 *  1. Query retry policy — at most one retry, never on overload signals.
 *  2. Error reporter — skips overload errors, dedupes 5 min, circuit-breaks.
 *  3. Analytics — batches tracks into one array insert, samples perf events.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const insertMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpcMock(...a),
    from: () => ({ insert: (...a: unknown[]) => insertMock(...a) }),
  },
}));
vi.mock("@/lib/current-user", () => ({
  currentSession: async () => ({ access_token: "token-abcdefghijklmnop" }),
  currentUserId: async () => "user-1",
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => ({ authConfirmed: true, actorRevision: 0, user: { id: "user-1" } }),
  },
}));
vi.mock("@/lib/server-fn-client-breadcrumb", () => ({
  getLastServerFnBreadcrumb: () => null,
}));

import {
  serverFnRetry,
  serverFnRetryDelay,
  isBackendUnavailableError,
} from "@/lib/query-client";
import { TimeoutError } from "@/lib/timeout";
import { reportClientError, __resetErrorReporterForTests } from "@/lib/error-reporter";
import {
  track,
  flushAnalytics,
  __resetAnalyticsBufferForTests,
  __getPendingAnalyticsForTests,
} from "@/lib/analytics";

const withStatus = (msg: string, status: number) => Object.assign(new Error(msg), { status });
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  rpcMock.mockReset();
  insertMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "debug").mockImplementation(() => {});
  __resetErrorReporterForTests();
  __resetAnalyticsBufferForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("query retry policy", () => {
  const table: Array<[string, unknown, boolean]> = [
    ["TimeoutError", new TimeoutError("getIdentity timed out after 7000ms"), false],
    ["statement timeout (57014)", { code: "57014", message: "canceling statement due to statement timeout" }, false],
    ["AbortError", Object.assign(new Error("The operation was aborted"), { name: "AbortError" }), false],
    ["network TypeError", new TypeError("Failed to fetch"), false],
    ["500", withStatus("boom", 500), false],
    ["503", withStatus("Service Unavailable", 503), false],
    ["504", withStatus("Gateway Timeout", 504), false],
    ["server hiccup message", new Error("server function returned 500"), false],
    ["400", withStatus("bad", 400), false],
    ["404", withStatus("missing", 404), false],
    ["429", withStatus("slow down", 429), false],
    ["401 auth", withStatus("Unauthorized", 401), false],
    ["generic error", new Error("Cannot read properties of undefined"), true],
  ];

  it.each(table)("%s → first retry allowed = %s", (_label, err, expected) => {
    expect(serverFnRetry(0, err)).toBe(expected);
  });

  it("generic errors retry at most once", () => {
    const err = new Error("something odd");
    expect(serverFnRetry(0, err)).toBe(true);
    expect(serverFnRetry(1, err)).toBe(false);
  });

  it("backoff starts at 2s, caps at 30s, and adds jitter", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(serverFnRetryDelay(0)).toBe(2_000);
    expect(serverFnRetryDelay(10)).toBe(30_000);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    expect(serverFnRetryDelay(0)).toBeGreaterThan(2_000);
    expect(serverFnRetryDelay(0)).toBeLessThanOrEqual(2_500);
    expect(serverFnRetryDelay(10)).toBe(30_000);
  });

  it("classifies a plain logic error as not an overload signal", () => {
    expect(isBackendUnavailableError(new Error("x is not a function"))).toBe(false);
  });
});

describe("error reporter backpressure", () => {
  it("does not write timeouts, network errors or 5xx to the DB", async () => {
    await reportClientError({ source: "react-query", message: "[\"x\"] getX timed out after 7000ms" });
    await reportClientError({ source: "react-query", message: "Failed to fetch" });
    await reportClientError({ source: "react-query", message: "boom", context: { status: 503 } });
    expect(rpcMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      "[error-reporter] backend unavailable; not reported",
      expect.anything(),
    );
  });

  it("reports ordinary errors once per 5-minute dedupe window", async () => {
    vi.useFakeTimers();
    rpcMock.mockResolvedValue({ error: null });
    await reportClientError({ source: "ui", message: "render crash" });
    vi.advanceTimersByTime(4 * 60_000);
    await reportClientError({ source: "ui", message: "render crash" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("report_client_occurrence", expect.anything());
    vi.advanceTimersByTime(61_000);
    await reportClientError({ source: "ui", message: "render crash" });
    expect(rpcMock).toHaveBeenCalledTimes(2);
  });

  it("opens the circuit after 3 failed attempts in 60s and pauses 5 minutes", async () => {
    vi.useFakeTimers();
    rpcMock.mockResolvedValue({ error: { message: "permission denied" } });
    await reportClientError({ source: "ui", message: "a" }); // occurrence + legacy fail (2)
    await reportClientError({ source: "ui", message: "b" }); // occurrence fails (3) → open
    expect(rpcMock).toHaveBeenCalledTimes(3);
    await reportClientError({ source: "ui", message: "c" });
    await reportClientError({ source: "ui", message: "d" });
    expect(rpcMock).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(5 * 60_000 + 1);
    rpcMock.mockResolvedValue({ error: null });
    await reportClientError({ source: "ui", message: "e" });
    expect(rpcMock).toHaveBeenCalledTimes(4);
  });

  it("never throws, even when the RPC rejects", async () => {
    rpcMock.mockRejectedValue(new Error("kaboom"));
    await expect(reportClientError({ source: "ui", message: "z" })).resolves.toBeUndefined();
  });
});

describe("analytics batching", () => {
  it("batches N tracks into one array insert, flushed on pagehide", async () => {
    insertMock.mockResolvedValue({ error: null });
    for (let i = 0; i < 5; i++) track("batch_test_event", { i });
    expect(insertMock).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(insertMock).toHaveBeenCalledTimes(1));
    const rows = insertMock.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(Array.isArray(rows)).toBe(true);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ name: "batch_test_event", user_id: "user-1", props: { i: 0 } });
  });

  it("flushes when the queue reaches 20 events and every 15s otherwise", async () => {
    vi.useFakeTimers();
    insertMock.mockResolvedValue({ error: null });
    for (let i = 0; i < 20; i++) track("batch_threshold_event", { i });
    await vi.advanceTimersByTimeAsync(0);
    expect(insertMock).toHaveBeenCalledTimes(1);
    expect((insertMock.mock.calls[0][0] as unknown[]).length).toBe(20);

    track("batch_interval_event");
    await vi.advanceTimersByTimeAsync(14_000);
    expect(insertMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(insertMock).toHaveBeenCalledTimes(2);
  });

  it("flushes on visibilitychange → hidden", async () => {
    insertMock.mockResolvedValue({ error: null });
    track("batch_visibility_event");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(insertMock).toHaveBeenCalledTimes(1));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });

  it("drops a failed batch and pauses flushing for 60s", async () => {
    vi.useFakeTimers();
    insertMock.mockResolvedValue({ error: { message: "timeout" } });
    track("batch_fail_event");
    await flushAnalytics();
    expect(insertMock).toHaveBeenCalledTimes(1);

    insertMock.mockResolvedValue({ error: null });
    track("batch_after_fail");
    await flushAnalytics();
    expect(insertMock).toHaveBeenCalledTimes(1); // paused
    await vi.advanceTimersByTimeAsync(61_000);
    expect(insertMock).toHaveBeenCalledTimes(2);
    const rows = insertMock.mock.calls[1][0] as Array<{ name: string }>;
    expect(rows.map((r) => r.name)).toEqual(["batch_after_fail"]); // failed batch not retried
  });

  it("caps the pending queue at 200 (drops oldest) while paused", async () => {
    vi.useFakeTimers();
    insertMock.mockResolvedValue({ error: { message: "down" } });
    track("seed");
    await flushAnalytics(); // fail → pause
    for (let i = 0; i < 250; i++) track("cap_event", { i });
    const q = __getPendingAnalyticsForTests();
    expect(q).toHaveLength(200);
    expect(q[0].props).toEqual({ i: 50 });
  });

  it("drops perf.image_load and samples perf.tab_switch_tti at 10%", async () => {
    insertMock.mockResolvedValue({ error: null });
    track("perf.image_load", { surface: "home", ms: 10 });
    const rand = vi.spyOn(Math, "random");
    rand.mockReturnValue(0.5);
    track("perf.tab_switch_tti", { ms: 100 });
    rand.mockReturnValue(0.05);
    track("perf.tab_switch_tti", { ms: 200 });
    rand.mockRestore();
    const names = __getPendingAnalyticsForTests().map((r) => [r.name, r.props]);
    expect(names).toEqual([["perf.tab_switch_tti", { ms: 200 }]]);
  });
});
