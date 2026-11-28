import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN = "11111111-1111-4111-8111-111111111111";
const ADMIN2 = "22222222-2222-4222-8222-222222222222";
const PERSON = "33333333-3333-4333-8333-333333333333";
const TARGET = "44444444-4444-4444-8444-444444444444";
const db = vi.hoisted(() => ({ rows: {} as Record<string, any>, used: new Set<string>(), fulfil: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: any) => data;
    const builder: any = {
      middleware: () => builder,
      inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }),
    };
    return builder;
  },
  createMiddleware: () => ({ server: () => ({}) }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const result = () => ({ data: table === "user_roles"
        ? (filters.user_id === ADMIN || filters.user_id === ADMIN2 ? [{ role: "admin" }] : [{ role: "member" }])
        : db.rows[table] ?? null, error: null });
      const q: any = {
        select: () => q,
        eq: (column: string, value: unknown) => { filters[column] = value; return q; },
        order: () => q,
        maybeSingle: async () => result(),
        then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject),
        insert: async (row: any) => {
          if (table === "mcp_confirm_token_uses") {
            if (db.used.has(row.nonce)) return { error: { code: "23505" } };
            db.used.add(row.nonce);
          }
          return { error: null };
        },
      };
      return q;
    },
  },
}));
vi.mock("@/lib/order-paid-fulfilment.server", () => ({ fulfilOrderCompetitionEntitlement: db.fulfil }));
import { retryOrderCompetitionFulfilment } from "@/lib/payments-flow.functions";
import { readCompetitionRecoverySummary } from "@/lib/order-recovery.server";

const invoke = async (data: Record<string, unknown>, userId = ADMIN) =>
  (retryOrderCompetitionFulfilment as any)({ data, context: { userId } });
const input = { order_id: ORDER, reason: "Verified paid entry" };

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only-signing-key");
  db.used.clear(); db.fulfil.mockReset().mockResolvedValue({ fulfilled: true, skipped: false });
  db.rows = {
    orders: { id: ORDER, status: "paid", user_id: PERSON, total_cents: 3000, currency: "MYR" },
    order_entitlements: { id: "binding", order_id: ORDER, kind: "tournament_entry", target_id: TARGET, user_id: PERSON,
      amount_cents: 3000, currency: "MYR", state: "pending", division_code: null, competition_season_id: null, competition_league_id: null },
    payments: [{ id: "payment", order_id: ORDER, user_id: PERSON, status: "succeeded", provider: "hitpay",
      provider_ref: "test-reference", amount_cents: 3000, currency: "MYR" }],
    tournament_registrations: { id: TARGET, user_id: PERSON, amount_cents: 3000, status: "pending_payment", cancelled_at: null },
  };
});
afterEach(() => vi.unstubAllEnvs());

describe("public admin recovery server function", () => {
  it("shares exact read-only eligibility, with no token redemption or fulfilment", async()=>{
    expect(await readCompetitionRecoverySummary(ORDER)).toMatchObject({eligible:true,binding_kind:"tournament_entry"});
    db.rows.tournament_registrations.status="confirmed"; db.rows.order_entitlements.state="fulfilled";
    expect(await readCompetitionRecoverySummary(ORDER)).toMatchObject({eligible:false,reason:"Competition entry is already fulfilled."});
    db.rows.tournament_registrations.status="pending_payment";
    expect(await readCompetitionRecoverySummary(ORDER)).toMatchObject({eligible:true});
    expect(db.used.size).toBe(0); expect(db.fulfil).not.toHaveBeenCalled();
  });
  it("offers an eligible preview, confirms once, and refuses replay", async () => {
    const preview = await invoke(input);
    expect(preview).toMatchObject({ phase: "preview", order_id: ORDER, summary: { eligible: true, status: "paid", binding_kind: "tournament_entry" } });
    expect(typeof preview.confirm_token).toBe("string");
    const confirmed = await invoke({ ...input, confirm_token: preview.confirm_token });
    expect(confirmed).toEqual({ phase: "completed", order_id: ORDER, fulfilled: true, skipped: false });
    await expect(invoke({ ...input, confirm_token: preview.confirm_token })).rejects.toThrow(/used/i);
    expect(db.fulfil).toHaveBeenCalledTimes(1);
  });

  it("propagates capacity failure, then requires a fresh preview token for retry", async () => {
    db.fulfil.mockRejectedValueOnce(new Error("[competition_entitlement_failed] competition_tournament_capacity_unavailable: retry when a place opens; request a fresh recovery preview"));
    const first = await invoke(input);
    await expect(invoke({ ...input, confirm_token: first.confirm_token })).rejects.toThrow(/capacity_unavailable.*retry.*fresh recovery preview/i);
    await expect(invoke({ ...input, confirm_token: first.confirm_token })).rejects.toThrow(/used/i);
    const fresh = await invoke(input);
    expect(fresh).toMatchObject({ phase: "preview", summary: { eligible: true, status: "paid" } });
    expect(fresh.confirm_token).not.toBe(first.confirm_token);
    expect(await invoke({ ...input, confirm_token: fresh.confirm_token })).toMatchObject({ phase: "completed", fulfilled: true });
    expect(db.fulfil).toHaveBeenCalledTimes(2);
  });

  it("rejects non-admins, cross-actor tokens, stale evidence and a changed reason", async () => {
    await expect(invoke(input, PERSON)).rejects.toThrow(/forbidden|admin/i);
    const preview = await invoke(input);
    await expect(invoke({ ...input, confirm_token: preview.confirm_token }, ADMIN2)).rejects.toThrow(/invalid/i);
    await expect(invoke({ ...input, reason: "A changed reason", confirm_token: preview.confirm_token })).rejects.toThrow(/stale/i);
    db.rows.payments[0].provider_ref = "changed-reference";
    await expect(invoke({ ...input, confirm_token: preview.confirm_token })).rejects.toThrow(/stale/i);
    expect(db.fulfil).not.toHaveBeenCalled();
  });

  it("issues no token for an unpaid order or absent valid payment and rejects a short reason", async () => {
    await expect(invoke({ ...input, reason: "short" })).rejects.toThrow();
    db.rows.orders.status = "pending";
    expect(await invoke(input)).toMatchObject({ phase: "preview", confirm_token: null, summary: { eligible: false } });
    db.rows.orders.status = "paid"; db.rows.payments[0].status = "pending_review";
    expect(await invoke(input)).toMatchObject({ phase: "preview", confirm_token: null, summary: { eligible: false } });
    expect(db.fulfil).not.toHaveBeenCalled();
  });
});
