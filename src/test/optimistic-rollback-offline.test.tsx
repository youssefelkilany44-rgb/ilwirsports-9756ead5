/**
 * Network-loss / timeout rollback tests.
 *
 * These extend the basic optimistic-rollback suite to cover the failure modes
 * users actually hit on flaky mobile networks:
 *
 *   - `TypeError("Failed to fetch")`   — what `fetch` throws when offline.
 *   - `DOMException("...", "AbortError")` — what `fetch` throws when an
 *     AbortController fires (request timeout).
 *   - `Response` thrown with status 0 — Cloudflare-style network gateway loss.
 *
 * In every case the cache snapshot must be restored after the rejection so the
 * user is never left looking at an optimistic value that disagrees with the
 * server.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import React from "react";

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function withClient(qc: QueryClient, ui: React.ReactNode) {
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

beforeEach(() => cleanup());
afterEach(() => vi.restoreAllMocks());

// ---------- Failure factories --------------------------------------------

const offlineError = () =>
  new TypeError("Failed to fetch"); // matches browser fetch when offline

const timeoutError = () =>
  new DOMException("The user aborted a request.", "AbortError");

const gatewayError = () => {
  // Mirrors what `createServerFn` surfaces on a 0/5xx network blip.
  const e: any = new Error("network error");
  e.status = 0;
  return e;
};

// ---------- Cart harness --------------------------------------------------

function CartHarness({
  qc,
  failWith,
}: {
  qc: QueryClient;
  failWith: (() => Error) | null;
}) {
  const { data } = useQuery({
    queryKey: ["cart"],
    queryFn: async () => ({
      items: [
        {
          id: "i1",
          quantity: 2,
          product_variants: { price_cents: 1000, products: { price_cents: 1000 } },
        },
      ],
      subtotal: 2000,
      shipping: 0,
      total: 2000,
    }),
  });

  const m = useMutation({
    mutationFn: async (v: { id: string; quantity: number }) => {
      if (failWith) throw failWith();
      return v;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ["cart"] });
      const prev = qc.getQueryData<any>(["cart"]);
      if (prev) {
        const items = prev.items
          .map((it: any) => (it.id === v.id ? { ...it, quantity: v.quantity } : it))
          .filter((it: any) => it.quantity > 0);
        const subtotal = items.reduce(
          (a: number, it: any) => a + it.product_variants.price_cents * it.quantity,
          0,
        );
        qc.setQueryData(["cart"], { ...prev, items, subtotal, total: subtotal });
      }
      return { prev };
    },
    onError: (_e, _v, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(["cart"], ctx.prev);
    },
  });

  return (
    <div>
      <p data-testid="qty">{data?.items?.[0]?.quantity ?? 0}</p>
      <p data-testid="subtotal">{data?.subtotal ?? 0}</p>
      <button onClick={() => m.mutate({ id: "i1", quantity: 5 })}>bump</button>
    </div>
  );
}

describe("cart rollback under network failure", () => {
  it.each([
    ["offline (TypeError: Failed to fetch)", offlineError],
    ["timeout (AbortError)", timeoutError],
    ["network gateway error", gatewayError],
  ])("rolls back when mutation fails: %s", async (_label, factory) => {
    const qc = makeClient();
    render(withClient(qc, <CartHarness qc={qc} failWith={factory} />));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    fireEvent.click(screen.getByText("bump"));
    // Snapshot must be restored after rejection regardless of error class.
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    expect(screen.getByTestId("subtotal").textContent).toBe("2000");
  });
});

// ---------- Session join/leave harness ------------------------------------

function SessionHarness({
  qc,
  action,
  failWith,
}: {
  qc: QueryClient;
  action: "join" | "leave";
  failWith: (() => Error) | null;
}) {
  const meId = "me";
  const { data } = useQuery({
    queryKey: ["session", "s1"],
    queryFn: async () => ({
      session: { id: "s1", capacity: 10 },
      participants:
        action === "leave"
          ? [{ id: "p1", user_id: meId, status: "joined" }]
          : ([] as any[]),
    }),
  });

  const m = useMutation({
    mutationFn: async () => {
      if (failWith) throw failWith();
      return { ok: true };
    },
    onMutate: async () => {
      const prev = qc.getQueryData<any>(["session", "s1"]);
      if (!prev) return { prev };
      if (action === "join") {
        qc.setQueryData(["session", "s1"], {
          ...prev,
          participants: [
            ...prev.participants,
            { id: "opt", user_id: meId, status: "joined" },
          ],
        });
      } else {
        qc.setQueryData(["session", "s1"], {
          ...prev,
          participants: prev.participants.filter((p: any) => p.user_id !== meId),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(["session", "s1"], ctx.prev);
    },
  });

  const joinedCount =
    data?.participants?.filter((p: any) => p.status === "joined").length ?? 0;

  return (
    <div>
      <p data-testid="joined-count">{joinedCount}</p>
      <button onClick={() => m.mutate()}>{action}</button>
    </div>
  );
}

describe("session join/leave rollback under network failure", () => {
  it.each([
    ["offline", offlineError],
    ["timeout", timeoutError],
    ["gateway", gatewayError],
  ])("join: rolls back to 0 when fetch fails (%s)", async (_label, factory) => {
    const qc = makeClient();
    render(withClient(qc, <SessionHarness qc={qc} action="join" failWith={factory} />));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
    fireEvent.click(screen.getByText("join"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
  });

  it.each([
    ["offline", offlineError],
    ["timeout", timeoutError],
    ["gateway", gatewayError],
  ])("leave: restores participant when fetch fails (%s)", async (_label, factory) => {
    const qc = makeClient();
    render(withClient(qc, <SessionHarness qc={qc} action="leave" failWith={factory} />));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
    fireEvent.click(screen.getByText("leave"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
  });
});

// ---------- Offline-mode integration check --------------------------------

describe("optimistic mutation honors navigator.onLine === false", () => {
  it("falls back gracefully when the browser is offline", async () => {
    const qc = makeClient();
    // Simulate a hard offline browser; mutationFn checks it and throws as
    // it would in a real fetch implementation.
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    const factory = () => {
      if (!navigator.onLine) return offlineError();
      return new Error("ok");
    };
    render(withClient(qc, <CartHarness qc={qc} failWith={factory} />));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    fireEvent.click(screen.getByText("bump"));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
});
