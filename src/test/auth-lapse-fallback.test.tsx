/**
 * 401 / 403 fallback tests.
 *
 * For every authenticated React Query (cart, my-clubs, clubs, deen-feed,
 * my-orders, nearby-sessions, sports), verify that:
 *   1. A simulated 401 from the server fn does NOT throw out of useQuery,
 *      and the rendered output matches its safe empty state — never an
 *      error boundary or the catastrophic SSR error-page HTML.
 *   2. The global auth-lapse flag is set, so subsequent queries
 *      short-circuit (no retry storm).
 *   3. After clearAuthLapse() the next call fires the network again.
 *
 * Each query uses the typed `withAuthFallback` / `withAuthFallbackArray`
 * wrappers to enforce the fallback contract.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import React from "react";

import {
  withAuthFallback,
  withAuthFallbackArray,
  isAuthError,
} from "@/lib/query-client";
import {
  isAuthLapsed,
  clearAuthLapse,
  __resetAuthLapseForTests,
} from "@/lib/auth-lapse";

class HttpError extends Error {
  status: number;
  constructor(status: number, msg = "HTTP error") {
    super(msg);
    this.status = status;
  }
}

function renderWith(qc: QueryClient, ui: React.ReactNode) {
  return render(
    <QueryClientProvider client={qc}>{ui}</QueryClientProvider>,
  );
}

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, err) => {
          if (isAuthError(err) || isAuthLapsed()) return false;
          return count < 2;
        },
        // Critical: matches the production app default — auth errors must
        // NEVER be thrown into a React error boundary.
        throwOnError: (err) => !isAuthError(err),
      },
    },
  });
}

beforeEach(() => {
  cleanup();
  __resetAuthLapseForTests();
});

// ---------- Generic harness -------------------------------------------------

function QueryHarness<T>({
  queryKey,
  queryFn,
  renderEmpty,
  renderItem,
}: {
  queryKey: unknown[];
  queryFn: () => Promise<T[]>;
  renderEmpty: () => React.ReactNode;
  renderItem: (v: T, i: number) => React.ReactNode;
}) {
  const { data, isLoading } = useQuery({ queryKey, queryFn });
  if (isLoading) return <div>loading…</div>;
  const list = data ?? [];
  if (list.length === 0) return <>{renderEmpty()}</>;
  return <ul>{list.map(renderItem)}</ul>;
}

function NullableHarness<T>({
  queryKey,
  queryFn,
  renderEmpty,
  renderData,
}: {
  queryKey: unknown[];
  queryFn: () => Promise<T | null>;
  renderEmpty: () => React.ReactNode;
  renderData: (v: T) => React.ReactNode;
}) {
  const { data, isLoading } = useQuery({ queryKey, queryFn });
  if (isLoading) return <div>loading…</div>;
  if (data == null) return <>{renderEmpty()}</>;
  return <>{renderData(data)}</>;
}

// ---------- Per-query cases -------------------------------------------------

const CASES = [
  {
    name: "cart",
    key: ["cart"],
    server: vi.fn(async () => {
      throw new HttpError(401, "Unauthorized");
    }),
    fallback: { items: [] as any[], subtotal: 0, total: 0, shipping: 0 },
    emptyText: "your cart is empty",
  },
  {
    name: "my-clubs",
    key: ["my-clubs"],
    server: vi.fn(async () => {
      throw new HttpError(403, "Forbidden");
    }),
    array: true,
    emptyText: "no clubs yet",
  },
  {
    name: "clubs",
    key: ["clubs", ""],
    server: vi.fn(async () => {
      throw new HttpError(401, "Unauthorized");
    }),
    array: true,
    emptyText: "no clubs yet",
  },
  {
    name: "deen-feed",
    key: ["deen-feed"],
    server: vi.fn(async () => {
      throw new HttpError(401, "Unauthorized");
    }),
    fallback: null,
    emptyText: "session expired",
  },
  {
    name: "my-orders",
    key: ["my-orders"],
    server: vi.fn(async () => {
      throw new HttpError(401, "Unauthorized");
    }),
    array: true,
    emptyText: "you have no orders",
  },
  {
    name: "nearby-sessions",
    key: ["nearby-sessions", { sportId: null }],
    server: vi.fn(async () => {
      throw new HttpError(401, "Unauthorized");
    }),
    fallback: { items: [], nextCursor: null },
    emptyText: "no sessions",
  },
  {
    name: "sports",
    key: ["sports"],
    server: vi.fn(async () => {
      throw new HttpError(403, "Forbidden");
    }),
    array: true,
    emptyText: "no sports",
  },
] as const;

describe("Authenticated queries: 401 / 403 fallback contract", () => {
  for (const c of CASES) {
    it(`[${c.name}] resolves to safe empty state on 401/403 (no error boundary)`, async () => {
      const qc = makeClient();

      // Build the queryFn the route would use.
      const wrapped =
        "array" in c
          ? withAuthFallbackArray<any>(c.server as any)
          : withAuthFallback<any>(c.server as any, () =>
              (c as any).fallback,
            );

      const ui =
        "array" in c ? (
          <QueryHarness
            queryKey={c.key as any}
            queryFn={wrapped as any}
            renderEmpty={() => <p>{c.emptyText}</p>}
            renderItem={(v: any, i) => <li key={i}>{String(v)}</li>}
          />
        ) : (
          <NullableHarness
            queryKey={c.key as any}
            queryFn={wrapped as any}
            renderEmpty={() => <p>{c.emptyText}</p>}
            renderData={(v: any) => <p>data:{JSON.stringify(v)}</p>}
          />
        );

      // Render must not throw — if throwOnError leaked the auth error to
      // an error boundary, this would surface as an uncaught render.
      const errors: unknown[] = [];
      const origConsoleError = console.error;
      console.error = (...args: unknown[]) => errors.push(args);

      try {
        renderWith(qc, ui);
        // Wait past the loading state.
        await waitFor(() => {
          expect(screen.getByText(c.emptyText)).toBeTruthy();
        });

        // Server fn called exactly once — no retry storm.
        expect(c.server).toHaveBeenCalledTimes(1);

        // Auth-lapse flag now set globally.
        expect(isAuthLapsed()).toBe(true);
      } finally {
        console.error = origConsoleError;
      }

      // No React error boundary / "HTTPError" / unhandled escape.
      const joined = errors.map((a: any) => JSON.stringify(a)).join(" ");
      expect(joined).not.toMatch(/error boundary|unhandled|HTTPError/i);
    });
  }

  it("retry guard: lapse short-circuits subsequent queries until cleared", async () => {
    const qc = makeClient();

    const fnA = vi.fn(async () => {
      throw new HttpError(401);
    });
    const fnB = vi.fn(async () => ["item"]);

    const wrappedA = withAuthFallbackArray<string>(fnA as any);
    const wrappedB = withAuthFallbackArray<string>(fnB as any);

    // First call lapses.
    await wrappedA();
    expect(fnA).toHaveBeenCalledTimes(1);
    expect(isAuthLapsed()).toBe(true);

    // Second call short-circuits — returns [] WITHOUT firing the fn.
    const result = await wrappedB();
    expect(result).toEqual([]);
    expect(fnB).toHaveBeenCalledTimes(0);

    // Once auth recovers, queries fire again.
    clearAuthLapse();
    const result2 = await wrappedB();
    expect(result2).toEqual(["item"]);
    expect(fnB).toHaveBeenCalledTimes(1);
  });

  it("non-auth errors still throw normally (not silenced by fallback)", async () => {
    const fn500 = vi.fn(async () => {
      throw new HttpError(500);
    });
    const wrapped = withAuthFallbackArray<string>(fn500 as any);
    await expect(wrapped()).rejects.toMatchObject({ status: 500 });
    expect(isAuthLapsed()).toBe(false);
  });
});
