// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sid = "11111111-1111-4111-8111-111111111111";
const player = "22222222-2222-4222-8222-222222222222";
const waiter = "33333333-3333-4333-8333-333333333333";
const alternate = "44444444-4444-4444-8444-444444444444";
const h = vi.hoisted(() => ({
  offset: 45, leaveError: null as null | { code: string; message: string },
  waiterStatus: "waitlist", participantStatus: "joined", participantRsvpStatus: "pending", alternatePromoted: false,
  updates: [] as Array<{ table: string; value: Record<string, unknown> }>,
  rpcCalls: [] as string[],
  rpcArgs: [] as Array<Record<string, unknown>>,
  notifications: [] as Array<Record<string, unknown>>,
}));

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock("@/lib/cron-auth.server", () => ({ requireCronAuth: async () => null }));
vi.mock("@/lib/notify.server", () => ({ enqueueNotification: async (x: Record<string, unknown>) => {
  h.notifications.push(x); return { sent: true };
} }));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: vi.fn() }));
vi.mock("@/lib/rsvp.functions", () => ({ getVenuePrayerContext: vi.fn() }));
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: vi.fn() }));
vi.mock("@/lib/bland-calls.functions", () => ({ MAX_TRIES_PER_PLAYER: 2, runPlaceConfirmCall: vi.fn() }));
vi.mock("@/lib/ai-call-audit.server", () => ({ logAiCallAudit: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from(table: string) {
    let selection = "";
    let value: Record<string, unknown> | null = null;
    const filters: Record<string, unknown> = {};
    const finish = async () => {
      if (value) {
        h.updates.push({ table, value });
        if (table === "session_participants" && value.status === "left") {
          if (h.leaveError) return { data: null, error: h.leaveError };
          if (filters.status === "joined" && h.participantStatus !== "joined") return { data: null, error: null };
          // Simulate the already-attached database promotion trigger.
          h.participantStatus = "left";
          h.participantRsvpStatus = "out";
          if (!h.alternatePromoted) h.waiterStatus = "joined";
          return { data: { id: player }, error: null };
        }
        if (table === "session_participants" && value.status === "joined") h.waiterStatus = "joined";
        return { data: null, error: null };
      }
      if (table === "sessions" && selection.includes("start_at")) return { data: [{ id: sid, title: "Match", host_id: null,
        sport_id: null, capacity: 1, start_at: new Date(Date.now() + h.offset * 60_000).toISOString(), auto_release_unconfirmed: true }], error: null };
      if (table === "session_participants" && selection.includes("moderation_status")) return { data: [
        { user_id: player, status: "joined", moderation_status: "active", rsvp_status: h.offset ? "in" : "pending", reconfirmed_at: null, promoted_at: null },
      ], error: null };
      if (table === "session_participants" && selection === "status,rsvp_status") return { data: { status: h.participantStatus, rsvp_status: h.participantRsvpStatus }, error: null };
      if (table === "session_participants" && selection.includes("joined_at")) return { data: [{ user_id: waiter, id: waiter, joined_at: "2026-01-01" }], error: null };
      if (table === "session_participants" && filters.user_id === waiter) return { data: { user_id: waiter, status: h.waiterStatus }, error: null };
      if (table === "session_participants" && selection === "user_id") return { data: { user_id: waiter }, error: null };
      if (table === "sessions") return { data: { host_id: player }, error: null };
      return { data: [], error: null };
    };
    const q: any = {
      select: (s: string) => { selection = s; return q; },
      update: (v: Record<string, unknown>) => { value = v; return q; },
      insert: () => q,
      eq: (k: string, v: unknown) => { filters[k] = v; return q; },
      in: () => q, gte: () => q, lte: () => q, like: () => q, order: () => q, limit: () => q,
      maybeSingle: finish,
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => finish().then(resolve, reject),
    };
    return q;
  },
  async rpc(name: string, args: Record<string, unknown>) {
    h.rpcCalls.push(name);
    h.rpcArgs.push(args);
    if (name !== "release_session_participant_and_promote_waitlist") return { data: null, error: null };
    if (h.leaveError) return { data: null, error: h.leaveError };
    if (h.participantStatus !== "joined") {
      return { data: { updated: false, promoted_user_id: null }, error: null };
    }
    h.participantStatus = "left";
    const promotedUserId = h.alternatePromoted ? alternate : waiter;
    if (!h.alternatePromoted) h.waiterStatus = "joined";
    h.participantRsvpStatus = "out";
    return { data: { updated: true, previous_status: "joined", status: "left", promoted_user_id: promotedUserId }, error: null };
  },
} }));

const originalSecret = process.env.BLAND_WEBHOOK_SECRET;
beforeEach(() => { h.offset = 45; h.leaveError = null; h.waiterStatus = "waitlist"; h.participantStatus = "joined"; h.participantRsvpStatus = "pending"; h.alternatePromoted = false; h.updates = []; h.rpcCalls = []; h.rpcArgs = []; h.notifications = []; process.env.BLAND_WEBHOOK_SECRET = "test-secret"; });
afterAll(() => { if (originalSecret === undefined) delete process.env.BLAND_WEBHOOK_SECRET; else process.env.BLAND_WEBHOOK_SECRET = originalSecret; });

async function cron() {
  const { Route } = await import("@/routes/api/public/hooks/session-reminders");
  return (Route as any).options.server.handlers.POST({ request: new Request("https://example.invalid", { method: "POST" }) }) as Promise<Response>;
}
async function webhook() {
  const { Route } = await import("@/routes/api/public/hooks/bland-call");
  return (Route as any).options.server.handlers.POST({ request: new Request("https://example.invalid", {
    method: "POST", headers: { "x-bland-secret": "test-secret", "content-type": "application/json" },
    body: JSON.stringify({ completed: true, analysis: { answer: "no" }, metadata: { session_id: sid, user_id: player, attempt_id: "attempt" } }),
  }) }) as Promise<Response>;
}
const directPromotionAttempts = () => h.updates.filter((x) => x.table === "session_participants" && x.value.status === "joined");

describe("automatic seat-release failure boundaries", () => {
  it.each([45, 0])("cron %s-minute release returns retryable failure and never promotes after a lock error", async (offset) => {
    h.offset = offset; h.leaveError = { code: "55P03", message: "private lock detail" };
    const res = await cron();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false });
    expect(h.waiterStatus).toBe("waitlist");
    expect(directPromotionAttempts()).toHaveLength(0);
    expect(h.notifications.filter((x) => x.type === "waitlist_promoted")).toHaveLength(0);
  });

  it.each([45, 0])("cron %s-minute release uses the atomic DB promotion result", async (offset) => {
    h.offset = offset;
    const res = await cron();
    expect(res.status).toBe(200);
    expect(h.waiterStatus).toBe("joined");
    expect(directPromotionAttempts()).toHaveLength(0);
    expect(h.rpcCalls).toContain("release_session_participant_and_promote_waitlist");
    expect(h.rpcArgs.some((args) => args.p_action === "system_rsvp_out" && args.p_actor_id === null)).toBe(true);
  });

  it.each(["55P03", "08006"])("webhook rejects failed leave %s without promoting", async (code) => {
    h.leaveError = { code, message: "private database detail" };
    const res = await webhook();
    expect(res.status).toBe(code === "55P03" ? 503 : 500);
    expect(await res.json()).toMatchObject({ ok: false });
    expect(h.waiterStatus).toBe("waitlist");
    expect(directPromotionAttempts()).toHaveLength(0);
    expect(h.rpcCalls).toContain("release_session_participant_and_promote_waitlist");
    expect(h.rpcArgs.some((args) => args.p_action === "system_rsvp_out" && args.p_actor_id === null)).toBe(true);
  });

  it("webhook uses one system transition and notifies only its returned waiter", async () => {
    const res = await webhook();
    expect(res.status).toBe(200);
    expect(h.waiterStatus).toBe("joined");
    expect(directPromotionAttempts()).toHaveLength(0);
    expect(h.rpcCalls.filter((name) => name === "release_session_participant_and_promote_waitlist")).toHaveLength(1);
    expect(h.rpcArgs.some((args) => args.p_action === "system_rsvp_out" && args.p_actor_id === null)).toBe(true);
    expect(h.notifications.filter((x) => x.type === "waitlist_promoted")).toEqual([
      expect.objectContaining({ userId: waiter, dedupKey: `waitlist-promote:${sid}:${waiter}` }),
    ]);
  });

  it("reports an idempotent success for a replayed webhook without promoting twice", async () => {
    expect((await webhook()).status).toBe(200);
    const replay = await webhook();
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ ok: true, already_released: true });
    expect(directPromotionAttempts()).toHaveLength(0);
  });

  it("notifies the actual promoted player when the preselected waiter was skipped", async () => {
    // Models the DB's SKIP LOCKED choosing a different waiter than the cron pre-read.
    h.alternatePromoted = true;
    const res = await cron();
    expect(res.status).toBe(200);
    expect(h.notifications).toContainEqual(expect.objectContaining({ type: "waitlist_promoted", userId: alternate }));
    expect(directPromotionAttempts()).toHaveLength(0);
  });
});
