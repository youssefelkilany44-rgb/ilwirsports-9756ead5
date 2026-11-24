import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  order: { id: "order-a", user_id: "owner-a", payment_mode: "sandbox" } as {
    id: string; user_id: string | null; payment_mode: string | null;
  } | null,
  readError: null as { message: string } | null,
  writeError: null as { message: string } | null,
  upsert: vi.fn(),
  rows: new Map<string, Record<string, unknown>>(),
  deployment: "version-a",
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      if (table === "store_events") return {
        upsert: async (row: Record<string, unknown>, options: Record<string, unknown>) => {
          fixture.upsert(row, options);
          if (!fixture.writeError) {
            const key = row.event + ":" + row.event_id;
            if (!fixture.rows.has(key)) fixture.rows.set(key, { ...row });
          }
          return { error: fixture.writeError };
        },
      };
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => table === "orders"
          ? { data: fixture.order, error: fixture.readError }
          : { data: { active_version_id: fixture.deployment }, error: null },
      };
      return builder;
    },
  },
}));
import { recordStoreEvent } from "@/lib/store-events.server";

const paid = () => ({
  event: "payment_success" as const, order_id: "order-a", event_id: "order-a",
  user_id: "caller-cannot-replace-owner", amount_cents: 1500, currency: "MYR", mode: "live" as const,
});

beforeEach(() => {
  fixture.order = { id: "order-a", user_id: "owner-a", payment_mode: "sandbox" };
  fixture.readError = null;
  fixture.writeError = null;
  fixture.upsert.mockReset();
  fixture.rows.clear();
  fixture.deployment = "version-a";
});

describe("original transaction mode in analytics", () => {
  it("keeps a sandbox order in preview despite a later live runtime hint", async () => {
    expect(await recordStoreEvent(paid())).toEqual({ status: "accepted_or_duplicate" });
    expect(fixture.upsert.mock.calls[0][0]).toMatchObject({
      mode: "preview", user_id: "owner-a", amount_cents: 1500, currency: "MYR",
    });
  });

  it("keeps a live order live when runtime configuration later switches to sandbox", async () => {
    fixture.order!.payment_mode = "live";
    await recordStoreEvent({ ...paid(), mode: "preview" });
    expect(fixture.upsert.mock.calls[0][0].mode).toBe("live");
  });

  it("preserves first event identity and classification across webhook retries", async () => {
    await recordStoreEvent(paid());
    fixture.deployment = "version-b";
    await recordStoreEvent({ ...paid(), mode: "preview" });
    expect(fixture.rows.size).toBe(1);
    expect(fixture.rows.values().next().value).toMatchObject({ mode: "preview", version_id: "version-a" });
    expect(fixture.upsert.mock.calls[1][1]).toEqual({
      onConflict: "event,event_id", ignoreDuplicates: true,
    });
  });

  it("does not count a free entitlement as a paid-order conversion", async () => {
    fixture.order!.payment_mode = "free";
    expect(await recordStoreEvent({ ...paid(), amount_cents: 0 })).toEqual({ status: "skipped_free_order" });
    expect(fixture.upsert).not.toHaveBeenCalled();
  });

  it.each([null, "unknown", "preview"])("refuses to infer live from unclassified order mode %s", async (mode) => {
    fixture.order!.payment_mode = mode;
    expect(await recordStoreEvent(paid())).toEqual({
      status: "unavailable", reason: "original_payment_mode_unknown",
    });
    expect(fixture.upsert).not.toHaveBeenCalled();
  });

  it("refuses a failed, missing or mismatched order authority read", async () => {
    fixture.readError = { message: "unavailable" };
    expect((await recordStoreEvent(paid())).reason).toBe("order_unavailable");
    fixture.readError = null;
    fixture.order = null;
    expect((await recordStoreEvent(paid())).reason).toBe("order_unavailable");
    fixture.order = { id: "wrong-order", user_id: "owner-a", payment_mode: "live" };
    expect((await recordStoreEvent(paid())).reason).toBe("order_unavailable");
    expect(fixture.upsert).not.toHaveBeenCalled();
  });

  it("reports a PostgREST error as unconfirmed without leaking raw error content", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    fixture.writeError = { message: "sensitive provider/database context" };
    expect(await recordStoreEvent(paid())).toEqual({
      status: "unavailable", reason: "event_write_unconfirmed",
    });
    expect(warning).toHaveBeenCalledWith("[store_events] event_write_unconfirmed");
    expect(JSON.stringify(warning.mock.calls)).not.toContain("sensitive");
    warning.mockRestore();
  });

  it.each([
    { amount_cents: null }, { amount_cents: -1 }, { amount_cents: 0 },
    { amount_cents: 1.5 }, { currency: null }, { currency: "INVALID" },
  ])("does not invent amount or currency from incomplete money evidence %j", async (patch) => {
    expect((await recordStoreEvent({ ...paid(), ...patch })).reason).toBe("invalid_amount_or_currency");
    expect(fixture.upsert).not.toHaveBeenCalled();
  });

  it("uses order identity as the stable default receipt key", async () => {
    await recordStoreEvent({ ...paid(), event_id: undefined });
    expect(fixture.upsert.mock.calls[0][0].event_id).toBe("order-a");
  });
});
