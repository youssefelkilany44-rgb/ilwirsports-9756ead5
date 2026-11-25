import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain.middleware = () => chain;
    chain.inputValidator = () => chain;
    chain.handler = (handler: unknown) => handler;
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: state.rpc, from: state.from },
}));

import { listTestEvents } from "@/lib/deep-link-test.functions";
import { listEventNotifications } from "@/lib/notification-events.functions";
import { NOTIFICATION_EVENTS } from "@/lib/notification-events";

const actor = "00000000-0000-4000-8000-000000000001";
const campaign = "00000000-0000-4000-8000-000000000002";
const stamp = "2026-11-25T01:00:00+00:00";
const row = {
  id: "attempt:receipt:clicked",
  campaign_id: campaign,
  target_type: "notifications",
  target_id: null,
  resolved_route: "/notifications",
  event: "clicked",
  platform: "web",
  installed: null,
  error: null,
  created_at: stamp,
  evidence: "signed_receipt",
};
const readTests = listTestEvents as unknown as (args: {
  data: { limit: number };
  context: ReturnType<typeof context>;
}) => Promise<{ rows: Array<Record<string, unknown>>; total: number; complete: boolean }>;
const readEvent = listEventNotifications as unknown as (args: {
  data: { event: string; limit?: number };
  context: ReturnType<typeof context>;
}) => Promise<{ rows: Array<Record<string, unknown>> }>;
const context = (role: unknown = true) => ({
  userId: actor,
  supabase: { rpc: async () => ({ data: role, error: null }) },
});

beforeEach(() => {
  state.rpc.mockReset();
  state.from.mockReset();
});

describe("push diagnostic evidence boundaries", () => {
  it("reads the current administrator's canonical self-test projection", async () => {
    state.rpc.mockResolvedValue({ data: { rows: [row], total: 9, complete: false }, error: null });
    const result = await readTests({ data: { limit: 1 }, context: context() });
    expect(state.rpc).toHaveBeenCalledWith("read_push_self_test_events", {
      p_actor: actor,
      p_limit: 1,
    });
    expect(result).toMatchObject({
      rows: [{ event: "clicked", evidence: "signed_receipt", installed: null }],
      total: 9,
      complete: false,
    });
    expect(state.from).not.toHaveBeenCalled();
  });
  it("preserves the explicit unverified label on legacy logs", async () => {
    state.rpc.mockResolvedValue({
      data: {
        rows: [{ ...row, event: "delivered", evidence: "legacy_unverified" }],
        total: 1,
        complete: true,
      },
      error: null,
    });
    expect((await readTests({ data: { limit: 30 }, context: context() })).rows[0].evidence).toBe(
      "legacy_unverified",
    );
  });
  it("surfaces unavailable evidence instead of showing an empty successful view", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "private DB details" } });
    await expect(readTests({ data: { limit: 30 }, context: context() })).rejects.toThrow(
      "Test event evidence could not be loaded.",
    );
  });
  it("rejects malformed provenance or missing completeness", async () => {
    state.rpc.mockResolvedValue({
      data: { rows: [{ ...row, evidence: "delivered" }] },
      error: null,
    });
    await expect(readTests({ data: { limit: 30 }, context: context() })).rejects.toThrow();
  });
  it("requires a strict boolean admin receipt before reading private diagnostics", async () => {
    await expect(readTests({ data: { limit: 30 }, context: context("true") })).rejects.toThrow(
      "Forbidden",
    );
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("keeps inbox reads and historical delivery defaults out of device evidence", async () => {
    const history = [
      {
        id: "legacy",
        push_metrics_version: 1,
        status: "delivered",
        delivered_at: stamp,
        opened_at: stamp,
        clicked_at: stamp,
      },
      {
        id: "v2",
        push_metrics_version: 2,
        push_state: "provider_accepted",
        opened_at: stamp,
        clicked_at: stamp,
        push_received_at: null,
        push_displayed_at: null,
        push_opened_at: null,
        push_clicked_at: null,
      },
      {
        id: "observed",
        push_metrics_version: 2,
        push_state: "clicked",
        push_received_at: stamp,
        push_displayed_at: null,
        push_opened_at: stamp,
        push_clicked_at: stamp,
      },
    ].map((record) => ({
      user_id: actor,
      title: "Fixture",
      body: "Fixture",
      url: null,
      category: "messages",
      dedupe_key: `${NOTIFICATION_EVENTS[0].dedupePrefix}:fixture`,
      created_at: stamp,
      opened_at: null,
      clicked_at: null,
      push_state: "legacy_ambiguous",
      push_received_at: null,
      push_displayed_at: null,
      push_opened_at: null,
      push_clicked_at: null,
      ...record,
    }));
    const query: Record<string, unknown> = {};
    for (const method of ["select", "like", "order"]) query[method] = () => query;
    query.limit = async () => ({ data: history, error: null });
    state.from.mockReturnValue(query);
    const result = await readEvent({
      data: { event: NOTIFICATION_EVENTS[0].event },
      context: context(),
    });
    expect(result.rows[0]).toMatchObject({
      status: "legacy_ambiguous",
      received_at: null,
      opened_at: null,
      clicked_at: null,
      inbox_opened_at: stamp,
    });
    expect(result.rows[1]).toMatchObject({
      status: "provider_accepted",
      received_at: null,
      opened_at: null,
      clicked_at: null,
    });
    expect(result.rows[2]).toMatchObject({
      status: "clicked",
      received_at: stamp,
      opened_at: stamp,
      clicked_at: stamp,
      displayed_at: null,
    });
  });
});
