/**
 * E2E rollback tests for optimistic mutations.
 *
 * These tests do NOT mount full routes. Instead they exercise the exact
 * cache-mutation pattern used by:
 *   - src/routes/cart.tsx           (cart quantity update)
 *   - src/routes/sessions.$sessionId.tsx (join / leave)
 *
 * The contract under test:
 *   1. onMutate writes an optimistic value into the QueryClient.
 *   2. The UI reads from the cache and reflects the optimistic value.
 *   3. When the network call rejects, onError restores the snapshot.
 *   4. The UI then reflects the original value.
 */
import { describe, it, expect, beforeEach } from "vitest";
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

// ---------- Cart -----------------------------------------------------------

function CartHarness({ qc, fail }: { qc: QueryClient; fail: boolean }) {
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
      if (fail) throw new Error("network down");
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

describe("cart optimistic rollback", () => {
  it("applies optimistic update on success", async () => {
    const qc = makeClient();
    render(withClient(qc, <CartHarness qc={qc} fail={false} />));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    fireEvent.click(screen.getByText("bump"));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("5"));
    expect(screen.getByTestId("subtotal").textContent).toBe("5000");
  });

  it("rolls back when the mutation fails", async () => {
    const qc = makeClient();
    render(withClient(qc, <CartHarness qc={qc} fail={true} />));
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    fireEvent.click(screen.getByText("bump"));
    // Optimistic flip
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("5"));
    // Rollback after rejection
    await waitFor(() => expect(screen.getByTestId("qty").textContent).toBe("2"));
    expect(screen.getByTestId("subtotal").textContent).toBe("2000");
  });
});

// ---------- Session join / leave ------------------------------------------

function SessionHarness({
  qc,
  action,
  fail,
}: {
  qc: QueryClient;
  action: "join" | "leave";
  fail: boolean;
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
      if (fail) throw new Error("forbidden");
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

describe("session join/leave optimistic rollback", () => {
  it("join: rolls back to 0 participants on failure", async () => {
    const qc = makeClient();
    render(withClient(qc, <SessionHarness qc={qc} action="join" fail={true} />));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
    fireEvent.click(screen.getByText("join"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
  });

  it("join: keeps optimistic value on success", async () => {
    const qc = makeClient();
    render(withClient(qc, <SessionHarness qc={qc} action="join" fail={false} />));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
    fireEvent.click(screen.getByText("join"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
  });

  it("leave: rolls back the removal on failure", async () => {
    const qc = makeClient();
    render(withClient(qc, <SessionHarness qc={qc} action="leave" fail={true} />));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
    fireEvent.click(screen.getByText("leave"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("0"));
    await waitFor(() => expect(screen.getByTestId("joined-count").textContent).toBe("1"));
  });
});
