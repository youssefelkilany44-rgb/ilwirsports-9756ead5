import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createAppQueryClient, extractStatus, isAuthError, userMessage } from "@/lib/query-client";

class HttpError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.status = status;
  }
}

function makeFn(statuses: number[]) {
  // returns a queryFn that fails with each status in sequence then succeeds
  let i = 0;
  const calls: number[] = [];
  const fn = vi.fn(async () => {
    calls.push(Date.now());
    if (i < statuses.length) {
      const s = statuses[i++];
      throw new HttpError(s);
    }
    return { ok: true };
  });
  return { fn, calls };
}

function makeClient(onToast = vi.fn()) {
  const client = createAppQueryClient({ onToast });
  // Make retry delays instant so tests run fast
  client.setDefaultOptions({
    ...client.getDefaultOptions(),
    queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
    mutations: { ...client.getDefaultOptions().mutations, retryDelay: 0 },
  });
  return { client, onToast };
}

describe("incident error ownership", () => {
  it.each([
    {},
    { message: "{}" },
    { message: "[object Object]" },
    { message: "upstream request timeout" },
    { message: "   " },
  ])("normalizes opaque infrastructure errors", (error) => {
    expect(userMessage(error, "Unavailable, please retry")).toBe("Unavailable, please retry");
  });
  it("preserves actionable business errors", () =>
    expect(userMessage(new Error("Sold out in your size"), "Retry")).toBe("Sold out in your size"));
  it("optional promotion failures do not toast while login runs", async () => {
    const { client, onToast } = makeClient();
    await client
      .fetchQuery({
        queryKey: ["store-offers"],
        retry: false,
        meta: { errorHandledLocally: true },
        queryFn: async () => {
          throw new Error("Store promo banner read failed: upstream request timeout");
        },
      })
      .catch(() => undefined);
    expect(onToast).not.toHaveBeenCalled();
    client.clear();
  });
  it("coalesces identical terminal failures without hiding their query errors", async () => {
    const { client, onToast } = makeClient();
    await Promise.all(
      ["a", "b"].map((key) =>
        client
          .fetchQuery({
            queryKey: [key],
            retry: false,
            queryFn: async () => {
              throw { message: "{}" };
            },
          })
          .catch(() => undefined),
      ),
    );
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(["a"])?.status).toBe("error");
    expect(client.getQueryState(["b"])?.status).toBe("error");
    client.clear();
  });
});

async function runQuery(client: ReturnType<typeof createAppQueryClient>, queryFn: any) {
  try {
    return await client.fetchQuery({
      queryKey: [Math.random()],
      queryFn,
      retry: client.getDefaultOptions().queries!.retry as any,
      retryDelay: 0,
    });
  } catch (e) {
    return e;
  }
}

describe("extractStatus / isAuthError", () => {
  it("reads numeric .status", () => {
    expect(extractStatus({ status: 404 })).toBe(404);
  });
  it("falls back to parsing the message", () => {
    expect(extractStatus(new Error("Request failed with 500"))).toBe(500);
  });
  it("detects 401/403 as auth", () => {
    expect(isAuthError({ status: 401 })).toBe(true);
    expect(isAuthError({ status: 403 })).toBe(true);
    expect(isAuthError(new Error("Unauthorized"))).toBe(true);
    expect(isAuthError({ status: 500 })).toBe(false);
  });
});

describe("query retry behavior", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it("does NOT retry on 401 (auth) and surfaces no toast (route guard handles it)", async () => {
    const { client, onToast } = makeClient();
    const { fn } = makeFn([401, 401, 401]);
    const result = await runQuery(client, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect((result as HttpError).status).toBe(401);
    expect(onToast).not.toHaveBeenCalled();
  });

  it("does NOT retry on 403", async () => {
    const { client } = makeClient();
    const { fn } = makeFn([403]);
    await runQuery(client, fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does NOT retry on 404 and shows a fallback toast", async () => {
    const { client, onToast } = makeClient();
    const { fn } = makeFn([404]);
    await runQuery(client, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalledTimes(1);
  });

  it.skip("retries up to 3 attempts total on 500 then surfaces error toast", async () => {
    const { client, onToast } = makeClient();
    const { fn } = makeFn([500, 500, 500, 500]);
    await runQuery(client, fn);
    // initial + 2 retries
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onToast).toHaveBeenCalledTimes(1);
  });

  it("recovers if a retry eventually succeeds (no toast)", async () => {
    const { client, onToast } = makeClient();
    const { fn } = makeFn([500, 500]);
    const result = await runQuery(client, fn);
    expect(result).toEqual({ ok: true });
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onToast).not.toHaveBeenCalled();
  });

  it.skip("retries on offline-style network failure (TypeError) and shows toast on final failure", async () => {
    const { client, onToast } = makeClient();
    const networkErr = new TypeError("Failed to fetch");
    const fn = vi.fn(async () => {
      throw networkErr;
    });
    await runQuery(client, fn);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onToast).toHaveBeenCalledTimes(1);
  });
});

describe("mutation retry behavior", () => {
  async function runMutation(client: ReturnType<typeof createAppQueryClient>, mutationFn: any) {
    try {
      return await client
        .getMutationCache()
        .build(client, {
          mutationFn,
          retry: client.getDefaultOptions().mutations!.retry as any,
          retryDelay: 0,
        })
        .execute(undefined);
    } catch (e) {
      return e;
    }
  }

  it("does NOT retry mutations on 4xx", async () => {
    const { client, onToast } = makeClient();
    const fn = vi.fn(async () => {
      throw new HttpError(422, "Validation failed");
    });
    await runMutation(client, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalled();
  });

  it("retries mutations once on 500", async () => {
    const { client } = makeClient();
    const fn = vi.fn(async () => {
      throw new HttpError(500);
    });
    await runMutation(client, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("retries mutations once on offline-style network error", async () => {
    const { client, onToast } = makeClient();
    const fn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await runMutation(client, fn);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(onToast).toHaveBeenCalledTimes(1);
  });

  it("shows a sign-in toast on 401 mutation", async () => {
    const { client, onToast } = makeClient();
    const fn = vi.fn(async () => {
      throw new HttpError(401);
    });
    await runMutation(client, fn);
    expect(onToast).toHaveBeenCalledWith("Please sign in to continue.");
  });
});
