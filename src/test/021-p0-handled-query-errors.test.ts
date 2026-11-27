// P0-1 / P0-3 / P0-4 — a query that opts into `meta.errorHandledLocally` has
// already rendered its own user-facing state ("Receipt not found", "Sign in to
// buy"). The query cache must not write those to client_errors or toast them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logQueryError = vi.hoisted(() => vi.fn());
const reportClientError = vi.hoisted(() => vi.fn());

vi.mock("@/lib/query-logger", () => ({ logQueryError }));
vi.mock("@/lib/error-reporter", () => ({ reportClientError }));

import { createAppQueryClient } from "@/lib/query-client";
import { __resetAuthLapseForTests, isAuthLapsed } from "@/lib/auth-lapse";

const FLUSH = () => new Promise((r) => setTimeout(r, 10));

async function failQuery(opts: { meta?: Record<string, unknown>; error: unknown }) {
  const toasts: string[] = [];
  const client = createAppQueryClient({ onToast: (m) => toasts.push(m) });
  await client
    .fetchQuery({
      queryKey: ["p0-probe"],
      meta: opts.meta,
      retry: false,
      queryFn: () => Promise.reject(opts.error),
    })
    .catch(() => {});
  await FLUSH();
  client.clear();
  return toasts;
}

describe("P0-1/3/4: handled query errors are not reported", () => {
  beforeEach(() => {
    __resetAuthLapseForTests();
    logQueryError.mockReset();
    reportClientError.mockReset();
  });
  afterEach(() => {
    __resetAuthLapseForTests();
  });

  it("errorHandledLocally === true: logQueryError is NOT called and no toast fires", async () => {
    const toasts = await failQuery({
      meta: { errorHandledLocally: true },
      error: new Error("QUOTE_SIGN_IN_REQUIRED"),
    });
    expect(logQueryError).not.toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });

  it("local toast handling keeps incident logging", async () => {
    const toasts = await failQuery({
      meta: { errorToastHandledLocally: true },
      error: new Error("Required migration unavailable"),
    });
    expect(logQueryError).toHaveBeenCalledTimes(1);
    expect(toasts).toEqual([]);
  });

  it("WITHOUT the flag: the same error IS logged and toasted", async () => {
    const toasts = await failQuery({ error: new Error("QUOTE_SIGN_IN_REQUIRED") });
    expect(logQueryError).toHaveBeenCalledTimes(1);
    expect(logQueryError.mock.calls[0][0]).toEqual(["p0-probe"]);
    expect(logQueryError.mock.calls[0][2]).toMatchObject({ source: "query-cache" });
    expect(toasts.length).toBe(1);
  });

  it("errorHandledLocally !== true (any other value) still logs", async () => {
    for (const value of [false, undefined, "true", 1]) {
      logQueryError.mockReset();
      await failQuery({
        meta: value === undefined ? undefined : { errorHandledLocally: value },
        error: new Error("Order not found"),
      });
      expect(logQueryError, `meta.errorHandledLocally = ${String(value)}`).toHaveBeenCalledTimes(1);
    }
  });

  it("auth-error path is unchanged: 401 short-circuits without a toast", async () => {
    const toasts = await failQuery({
      meta: { errorHandledLocally: true },
      error: Object.assign(new Error("jwt expired"), { status: 401 }),
    });
    expect(isAuthLapsed()).toBe(true);
    expect(toasts).toEqual([]);
  });
});
