import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const streamState = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  selections: [] as string[],
  actor: "fixture",
  revision: 1,
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: streamState.actor },
    session: { user: { id: streamState.actor } },
    loading: false,
    authConfirmed: true,
    actorRevision: streamState.revision,
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: (columns: string) => {
          streamState.selections.push(columns);
          return query;
        },
        order: () => query,
        range: () => query,
        eq: () => query,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve({
            data: streamState.rows,
            error: null,
            count: streamState.rows.length,
          }).then(resolve, reject),
      };
      return query;
    },
  },
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: () => () => {},
}));

import { TransactionStream } from "@/components/admin/payments/TransactionStream";

afterEach(() => {
  cleanup();
  streamState.rows = [];
  streamState.selections = [];
  streamState.actor = "fixture";
  streamState.revision = 1;
});

describe("TransactionStream historical payment mode", () => {
  it("does not render the old transaction cache after a direct actor switch", async () => {
    streamState.rows = [
      {
        id: "private-a",
        created_at: "2026-10-01T12:00:00.000Z",
        amount_cents: 987654,
        currency: "MYR",
        provider: "hitpay",
        status: "succeeded",
        orders: null,
      },
    ];
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60000 } },
    });
    const ui = render(
      <QueryClientProvider client={client}>
        <TransactionStream />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(1));
    expect(ui.container.textContent).toContain("9876.54");
    streamState.rows = [];
    streamState.actor = "other";
    streamState.revision = 2;
    ui.rerender(
      <QueryClientProvider client={client}>
        <TransactionStream />
      </QueryClientProvider>,
    );
    expect(ui.container.textContent).not.toContain("9876.54");
    await waitFor(() => expect(ui.container.textContent).toContain("No payments found"));
    streamState.actor = "fixture";
    streamState.revision = 3;
    ui.rerender(
      <QueryClientProvider client={client}>
        <TransactionStream />
      </QueryClientProvider>,
    );
    expect(ui.container.textContent).not.toContain("9876.54");
    await waitFor(() => expect(ui.container.textContent).toContain("No payments found"));
    client.clear();
  });
  it("uses the linked order's recorded HitPay mode and keeps missing modes honest", async () => {
    streamState.rows = [
      {
        id: "sandbox-payment",
        created_at: "2026-10-01T12:00:00.000Z",
        amount_cents: 1000,
        currency: "MYR",
        provider: "hitpay",
        provider_ref: "pay_opaque_1",
        order_id: "order-sandbox",
        session_id: null,
        status: "succeeded",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: {
          id: "order-sandbox",
          status: "paid",
          member_tier_snapshot: null,
          shipping_name: null,
          payment_mode: "sandbox",
        },
      },
      {
        id: "live-payment",
        created_at: "2026-10-01T11:30:00.000Z",
        amount_cents: 1500,
        currency: "MYR",
        provider: "hitpay",
        provider_ref: "test_live_ref",
        order_id: "order-live",
        session_id: null,
        status: "succeeded",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: {
          id: "order-live",
          status: "paid",
          member_tier_snapshot: null,
          shipping_name: null,
          payment_mode: "live",
        },
      },
      {
        id: "invalid-mode-payment",
        created_at: "2026-10-01T11:15:00.000Z",
        amount_cents: 1750,
        currency: "MYR",
        provider: "hitpay",
        provider_ref: "ordinary_reference",
        order_id: "order-invalid-mode",
        session_id: null,
        status: "pending",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: {
          id: "order-invalid-mode",
          status: "pending",
          member_tier_snapshot: null,
          shipping_name: null,
          payment_mode: "staging",
        },
      },
      {
        id: "missing-mode-payment",
        created_at: "2026-10-01T11:10:00.000Z",
        amount_cents: 1850,
        currency: "MYR",
        provider: "hitpay",
        provider_ref: "ordinary_reference_without_mode",
        order_id: "order-missing-mode",
        session_id: null,
        status: "pending",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: {
          id: "order-missing-mode",
          status: "pending",
          member_tier_snapshot: null,
          shipping_name: null,
          payment_mode: null,
        },
      },
      {
        id: "unknown-payment",
        created_at: "2026-10-01T11:00:00.000Z",
        amount_cents: 2000,
        currency: "MYR",
        provider: "hitpay",
        provider_ref: "test_reference_is_not_mode_evidence",
        order_id: null,
        session_id: null,
        status: "pending",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: null,
      },
      {
        id: "manual-payment",
        created_at: "2026-10-01T10:00:00.000Z",
        amount_cents: 3000,
        currency: "MYR",
        provider: "manual",
        provider_ref: null,
        order_id: null,
        session_id: null,
        status: "succeeded",
        receipt_confidence: null,
        receipt_status: null,
        user_id: null,
        orders: null,
      },
    ];

    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <TransactionStream activeMode="live" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(container.querySelectorAll("tbody tr")).toHaveLength(6));
    const rows = Array.from(container.querySelectorAll("tbody tr"));
    expect(rows[0]?.textContent).toContain("SANDBOX");
    expect(rows[1]?.textContent).toContain("LIVE");
    expect(rows[2]?.textContent).toContain("UNKNOWN");
    expect(rows[3]?.textContent).toContain("UNKNOWN");
    expect(rows[4]?.textContent).toContain("UNKNOWN");
    expect(rows[5]?.textContent).toContain("Manual");
    expect(streamState.selections[0]).toContain("payment_mode");
  });
});
