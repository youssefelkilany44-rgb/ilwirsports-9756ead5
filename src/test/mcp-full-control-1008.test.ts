/**
 * 2026-10-08 — MCP full control: host remove/delete/refund-owed + store orders,
 * refunds, sales report, bulk product edits. Exercised through the real tool
 * handlers against an in-memory Supabase fake (pattern: mcp-host-store-016).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
type Write = { table: string; op: string; payload: any };

const db: { tables: Record<string, Row[]>; roles: Record<string, string[]>; writes: Write[]; rpc: Array<{ fn: string; params: any }>; serverRowCap: number | null; embeddedItemsCap: number | null } = {
  tables: {},
  roles: {},
  writes: [],
  rpc: [],
  serverRowCap: null,
  embeddedItemsCap: null,
};
let seq = 0;
let snapshotFault: "error" | "invalid" | null = null;
let transformSnapshot: ((snapshot: Row) => unknown) | null = null;
let releaseFixture: { promotedUserId?: string | null; concurrentlyJoinedUserId?: string } = {};

function builder(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  const ordering: Array<{ column: string; ascending: boolean }> = [];
  let op = "select";
  let payload: any = null;
  let projection = "*";
  let head = false;
  let limitN: number | null = null;
  let rangeStart = 0;
  let rangeEnd: number | null = null;
  let mode: "many" | "single" | "maybe" = "many";
  const run = () => {
    // The merchant reader verifies each embedded relation against a direct
    // exact-count read. Derive both from the same fixture unless a test has
    // deliberately supplied an independent direct table.
    const rows: Row[] =
      table === "user_roles"
        ? Object.entries(db.roles).flatMap(([user_id, roles]) =>
            roles.map((role) => ({ user_id, role })),
          )
        : ["order_items", "order_entitlements", "free_claims"].includes(table) && !db.tables[table]
      ? (db.tables.orders ?? []).flatMap((order) =>
              (order[table] ?? []).map((item: Row, index: number) => ({
            ...item, id: item.id ?? `line-${order.id}-${index}`, order_id: order.id,
          })))
      : db.tables[table] ?? (db.tables[table] = []);
    if (op === "insert" || op === "upsert") {
      const list = (Array.isArray(payload) ? payload : [payload]).map((p: Row) => ({ id: p.id ?? `gen-${++seq}`, ...p }));
      db.writes.push({ table, op, payload });
      rows.push(...list);
      return { data: list, error: null };
    }
    const hit = rows.filter((r) => filters.every((f) => f(r)));
    if (op === "update") {
      db.writes.push({ table, op, payload });
      for (const r of hit) Object.assign(r, payload);
      return { data: hit, error: null };
    }
    if (op === "delete") {
      db.writes.push({ table, op, payload: null });
      db.tables[table] = rows.filter((r) => !hit.includes(r));
      return { data: hit, error: null };
    }
    if (head) return { data: null, error: null, count: hit.length };
    const sorted = hit.slice().sort((a, b) => {
      for (const { column, ascending } of ordering) {
        const comparison = String(a[column] ?? "").localeCompare(String(b[column] ?? ""));
        if (comparison) return ascending ? comparison : -comparison;
      }
      return 0;
    });
    const cap = Math.min(
      limitN ?? hit.length,
      db.serverRowCap ?? hit.length,
      rangeEnd === null ? hit.length : rangeEnd - rangeStart + 1,
    );
    const selected = sorted.slice(rangeStart, rangeStart + cap);
    const data =
      table === "orders"
        ? selected.map((order) => {
            const result = { ...order };
            for (const relation of [
              "order_items",
              "order_entitlements",
              "free_claims",
              "payments",
            ]) {
              if (!projection.includes(`${relation}(`)) continue;
              const direct = db.tables[relation];
              const children = direct
                ? direct.filter((child) => child.order_id === order.id)
                : (order[relation] ?? []).map((child: Row) => ({ ...child, order_id: order.id }));
              result[relation] =
                relation === "order_items" && db.embeddedItemsCap !== null
                  ? children.slice(0, db.embeddedItemsCap)
                  : children;
            }
            return result;
          })
        : selected;
    return { data, error: null, count: hit.length };
  };
  const finish = () => {
    const res = run();
    if (mode === "many") return res;
    const list = (res.data ?? []) as Row[];
    if (mode === "single" && list.length !== 1) return { data: null, error: { message: "not one row" } };
    return { data: list[0] ?? null, error: null };
  };
  const b: any = {
    select: (columns = "*", o?: { head?: boolean }) => (
      (projection = columns),
      (head = !!o?.head),
      b
    ),
    insert: (p: any) => ((op = "insert"), (payload = p), b),
    upsert: (p: any) => ((op = "upsert"), (payload = p), b),
    update: (p: any) => ((op = "update"), (payload = p), b),
    delete: () => ((op = "delete"), b),
    eq: (c: string, v: any) => (filters.push((r) => r[c] === v), b),
    neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), b),
    in: (c: string, vs: any[]) => (filters.push((r) => vs.includes(r[c])), b),
    gte: (c: string, v: any) => (filters.push((r) => String(r[c]) >= String(v)), b),
    lte: (c: string, v: any) => (filters.push((r) => String(r[c]) <= String(v)), b),
    lt: (c: string, v: unknown) => (filters.push((r) => String(r[c]) < String(v)), b),
    like: () => b,
    ilike: () => b,
    order: (column: string, options?: { ascending?: boolean }) => (
      ordering.push({ column, ascending: options?.ascending !== false }),
      b
    ),
    limit: (n: number) => ((limitN = n), b),
    range: (from: number, to: number) => ((rangeStart = from), (rangeEnd = to), b),
    single: () => ((mode = "single"), Promise.resolve(finish())),
    maybeSingle: () => ((mode = "maybe"), Promise.resolve(finish())),
    then: (res: any, rej: any) => Promise.resolve(finish()).then(res, rej),
  };
  return b;
}

function fakeClient() {
  return {
    from: (t: string) => builder(t),
    rpc: (fn: string, params: any) => {
      db.rpc.push({ fn, params });
      if (fn === "has_role") {
        return Promise.resolve({ data: (db.roles[params._user_id] ?? []).includes(params._role), error: null });
      }
      if (fn === "release_session_participant_and_promote_waitlist") {
        const participant = (db.tables.session_participants ?? []).find(
          (row) => row.session_id === params.p_session_id && row.user_id === params.p_user_id,
        );
        if (!participant || params.p_action !== "host_kick" || participant.status === "attended") {
          return Promise.resolve({
            data: null,
            error: { code: "P0001", message: "transition refused" },
          });
        }
        const previousStatus = participant.status;
        if (previousStatus === "left" || previousStatus === "kicked") {
          return Promise.resolve({ data: { updated: false, status: previousStatus }, error: null });
        }
        participant.status = "kicked";
        // This optional independent transition makes the pre-RPC waitlist
        // preview stale. It must never be reported as this call's promotion.
        const concurrent = (db.tables.session_participants ?? []).find(
          (row) =>
            row.session_id === params.p_session_id &&
            row.user_id === releaseFixture.concurrentlyJoinedUserId,
        );
        if (concurrent) concurrent.status = "joined";
        const next =
          previousStatus === "joined"
            ? (db.tables.session_participants ?? [])
                .filter(
                  (row) => row.session_id === params.p_session_id && row.status === "waitlist",
                )
                .sort(
                  (a, b) =>
                    String(a.joined_at).localeCompare(String(b.joined_at)) ||
                    String(a.id).localeCompare(String(b.id)),
                )[0]
            : undefined;
        const promotedUserId =
          releaseFixture.promotedUserId !== undefined
            ? releaseFixture.promotedUserId
            : (next?.user_id ?? null);
        const promoted = (db.tables.session_participants ?? []).find(
          (row) => row.session_id === params.p_session_id && row.user_id === promotedUserId,
        );
        if (promoted) promoted.status = "joined";
        return Promise.resolve({
          data: {
            updated: true,
            status: "kicked",
            previous_status: previousStatus,
            promoted_user_id: promotedUserId,
          },
          error: null,
        });
      }
      if (fn === "store_merchandise_sales_snapshot_v1") {
        if (snapshotFault === "error") return Promise.resolve({ data: null, error: { message: "simulated database outage" } });
        if (snapshotFault === "invalid") return Promise.resolve({ data: { version: 1, complete: true, rows: null }, error: null });
        // The fixture emulates ONE PostgreSQL statement, not multiple REST
        // parent/child reads. Its rows must not be subject to REST embed caps.
        const filtered = (db.tables.orders ?? [])
          // The SQL inspects ALL order states to catch capture on a pending,
          // abandoned or cancelled record instead of silently omitting money.
          .filter((o) => Date.parse(String(o.created_at)) >= Date.parse(params.p_from) &&
            Date.parse(String(o.created_at)) < Date.parse(params.p_to))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
        const paymentRefCounts = new Map<string, number>();
        for (const payment of (db.tables.payments ?? [])) {
          if (!payment.provider_ref) continue;
          const key = `${payment.provider}:${payment.provider_ref}`;
          paymentRefCounts.set(key, (paymentRefCounts.get(key) ?? 0) + 1);
        }
        const refundRefCounts = new Map<string, number>();
        for (const refund of (db.tables.refund_requests ?? [])) {
          if (!refund.provider_ref) continue;
          const key = String(refund.provider_ref);
          refundRefCounts.set(key, (refundRefCounts.get(key) ?? 0) + 1);
        }
        const snapshot = {
            version: 1, statement_at: "2026-11-23T00:00:00Z",
            complete: filtered.length <= 5000,
            rows: filtered.slice(0, 5001).map((o) => ({
              ...o,
              entitlement_count: Array.isArray(o.order_entitlements) ? o.order_entitlements.length : null,
              order_item_count: Array.isArray(o.order_items) ? o.order_items.length : null,
              order_items: Array.isArray(o.order_items) ? o.order_items.map((i: Row) => ({
                variant_id: i.variant_id ?? null,
                product_id: i.product_id ?? i.variant_id ?? null,
                product_title: i.product_title, quantity: i.quantity, unit_price_cents: i.unit_price_cents,
              })) : null,
              payment_rows: (db.tables.payments ?? []).filter((p) => p.order_id === o.id)
                .map((p) => ({
                  ...p, currency: p.currency ?? o.currency,
                  provider_ref_global_count: p.provider_ref
                    ? (paymentRefCounts.get(`${p.provider}:${p.provider_ref}`) ?? 0) : 0,
                })),
              payment_count: (db.tables.payments ?? []).filter((p) => p.order_id === o.id).length,
              refund_rows: (db.tables.refund_requests ?? []).filter((refund) => refund.order_id === o.id)
                .map((refund) => ({
                  ...refund,
                  provider_ref_global_count: refund.provider_ref
                    ? (refundRefCounts.get(String(refund.provider_ref)) ?? 0) : 0,
                })),
              refund_count: (db.tables.refund_requests ?? []).filter((refund) => refund.order_id === o.id).length,
              refund_cross_order_conflict: (db.tables.refund_requests ?? []).some((refund) =>
                (db.tables.payments ?? []).some((payment) =>
                  payment.id === refund.payment_id && payment.order_id === o.id &&
                  refund.order_id !== o.id)),
              order_entitlements: undefined,
            })),
        };
        return Promise.resolve({
          data: transformSnapshot ? transformSnapshot(snapshot) : snapshot,
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
    storage: { from: () => ({ remove: () => Promise.resolve({}) }) },
  };
}

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => fakeClient()) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeClient() }));
const enqueueNotification = vi.fn(async (_args: any) => ({ sent: true, notificationId: "n1" }));
vi.mock("@/lib/notify.server", () => ({ enqueueNotification, enqueueMany: vi.fn(async () => ({ sent: 0, skipped: 0 })) }));

const executeRefundOrder = vi.fn(async (input: any) => ({
  status: "UNVERIFIED",
  providerRef: null,
  railId: "hitpay-online",
  amount: input.amount ?? 5000,
  alreadyApplied: false,
}));
const resolveOrderRefundMode = vi.fn(async () => "sandbox");
vi.mock("@/lib/refund/refund-order", () => ({ executeRefundOrder, resolveOrderRefundMode }));
const updateOrderStatusCore = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/admin.functions", () => ({ updateOrderStatusCore }));
const authority = {
  updateProductDraft: vi.fn(async () => ({})),
  publishProduct: vi.fn(async () => ({})),
  unpublishProduct: vi.fn(async () => ({})),
};
vi.mock("@/lib/store/product-authority.server", () => authority);

const HOST = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const STAFF = "44444444-4444-4444-8444-444444444444";
const P1 = "55555555-5555-4555-8555-555555555551";
const P2 = "55555555-5555-4555-8555-555555555552";
const P3 = "55555555-5555-4555-8555-555555555553";
const W1 = "55555555-5555-4555-8555-555555555559";
const PAID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const EMPTY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const ORDER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const PROD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const VARIANT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const LINE = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const PAYMENT = "ffffffff-ffff-4fff-8fff-fffffffffff1";

const ctxFor = (u: string | null) =>
  ({ isAuthenticated: () => u !== null, getUserId: () => u, getToken: () => (u ? `t-${u}` : undefined) }) as any;
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeEach(() => {
  seq = 0;
  snapshotFault = null;
  transformSnapshot = null;
  releaseFixture = {};
  vi.clearAllMocks();
  process.env.SUPABASE_URL = "https://proj.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pub";
  delete process.env.HITPAY_MODE;
  db.writes = [];
  db.rpc = [];
  db.serverRowCap = null;
  db.embeddedItemsCap = null;
  db.roles = { [ADMIN]: ["admin"], [STAFF]: ["store_manager"] };
  const s = (id: string, over: Row = {}) => ({
    id, host_id: HOST, title: "Friday Futsal", start_at: inDays(3), end_at: inDays(3.1), capacity: 10,
    fee_cents: 0, currency: "MYR", venue_name: "Arena", venue_address: "Jalan 1", description: "",
    joins_locked: false, status: "scheduled", slug: id.slice(-4), visibility: "public", flex_match_id: null, ...over,
  });
  db.tables = {
    sessions: [s(PAID, { fee_cents: 1500 }), s(EMPTY)],
    session_participants: [
      { id: "sp-h", session_id: PAID, user_id: HOST, status: "joined", joined_at: "0" },
      { id: "sp-1", session_id: PAID, user_id: P1, status: "joined", joined_at: "1" },
      { id: "sp-2", session_id: PAID, user_id: P2, status: "attended", joined_at: "2" },
      { id: "sp-3", session_id: PAID, user_id: P3, status: "joined", joined_at: "3" },
      { id: "sp-w", session_id: PAID, user_id: W1, status: "waitlist", joined_at: "4" },
      { id: "sp-eh", session_id: EMPTY, user_id: HOST, status: "joined", joined_at: "0" },
    ],
    participant_payments: [
      { id: "pp-1", session_id: PAID, user_id: P1, status: "approved", amount_cents: 1500, created_at: "1" },
    ],
    profiles: [
      { id: P1, display_name: "Ali", username: "ali", phone: "+60123456789" },
      { id: W1, display_name: "Wan", username: "wan" },
    ],
    orders: [
      {
        id: ORDER, created_at: "2026-10-01T02:00:00Z", status: "paid", total_cents: 5000, subtotal_cents: 4500,
        shipping_cents: 500, currency: "MYR", guest_email: "buyer@example.com", shipping_phone: "+60198887777",
        shipping_name: "Buyer", shipping_address: "12 Jalan Rahsia", shipping_city: "Shah Alam",
        shipping_postcode: "40000", shipping_country: "MY", payment_mode: "sandbox", user_id: null,
        commerce_quote: null,
        carrier: null,
        tracking_number: null,
        tracking_url: null,
        order_items: [
          {
            id: LINE,
            order_id: ORDER,
            product_id: PROD,
            product_title: "Jersey",
            variant_label: null,
            quantity: 2,
            unit_price_cents: 2250,
            variant_id: VARIANT,
          },
        ],
        order_entitlements: [],
        free_claims: [],
      },
    ],
    payments: [
      {
        id: PAYMENT,
        order_id: ORDER,
        provider: "hitpay",
        provider_ref: "hp_1",
        status: "succeeded",
        amount_cents: 5000,
        created_at: "2026-10-01T02:01:00Z",
      },
    ],
    product_variants: [
      { id: VARIANT, product_id: PROD, products: { id: PROD, product_kind: "physical" } },
    ],
    products: [
      {
        id: PROD, title: "ILWIR Pro Jersey", slug: "pro-jersey", is_active: true, status: "published",
        description: "A long enough description of the modest full-length pro jersey.", price_cents: 12900,
        compare_at_price_cents: null, product_kind: "physical", metadata: {},
        product_images: [{ url: "https://x/j.webp", alt: "J" }], product_variants: [{ size: "M", stock: 1, price_cents: 12900 }],
      },
    ],
  };
});

const tool = async (f: string) => (await import(`../lib/mcp/tools/${f}.ts`)).default as any;
const call = async (f: string, input: any, u: string | null) => (await tool(f)).handler(input, ctxFor(u));
const code = (r: any) => r?.structuredContent?.error?.code ?? null;
const body = (r: any) => {
  const sc = r?.structuredContent ?? {};
  return Object.values(sc)[0] as any;
};

const reportWindow = {
  from: "2026-09-01T00:00:00Z",
  to: "2026-10-31T00:00:00Z",
  group_by: "day" as const,
};
function addVerifiedLiveSale(overrides: Row = {}) {
  const id = overrides.id ?? "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
  const base = db.tables.orders[0];
  const order: Row = {
    ...base,
    id,
    payment_mode: "live",
    order_items: base.order_items.map((item: Row) => ({ ...item, order_id: id })),
    ...overrides,
  };
  const payment = {
    id: `capture-${id}`,
    order_id: id,
    provider: "hitpay",
    provider_ref: `hp_${id}`,
    status: "succeeded",
    amount_cents: order.total_cents,
    currency: order.currency,
    created_at: order.created_at,
  };
  db.tables.orders.push(order);
  db.tables.payments.push(payment);
  return { order, payment };
}

const NEW_TOOLS: Record<string, string> = {
  "host-remove-player": "host_remove_player",
  "host-delete-session": "host_delete_session",
  "host-mark-refund": "host_mark_refund",
  "store-list-orders": "store_list_orders",
  "store-get-order": "store_get_order",
  "store-update-order-status": "store_update_order_status",
  "store-refund-order": "store_refund_order",
  "store-sales-report": "store_sales_report",
  "store-bulk-update-products": "store_bulk_update_products",
};

describe("registration", () => {
  it("all 9 tools are imported + registered with unique names", async () => {
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    const arr = (src.match(/tools:\s*wrapTools\(\[([\s\S]*?)\]\)/)?.[1] ?? "").split(",").map((s) => s.trim());
    for (const [file, name] of Object.entries(NEW_TOOLS)) {
      const imp = src.match(new RegExp(`import\\s+(\\w+)\\s+from\\s+"\\./tools/${file}"`));
      expect(imp, file).not.toBeNull();
      expect(arr).toContain(imp![1]);
      expect((await tool(file)).name).toBe(name);
      expect(src, `guidance mentions ${name}`).toContain(name);
    }
    const names = await Promise.all(
      [...src.matchAll(/from "\.\/tools\/([^"]+)"/g)].map(async (m) => (await tool(m[1])).name),
    );
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("host_remove_player", () => {
  it("guards: unauthenticated, stranger forbidden", async () => {
    const input = { session_id: PAID, user_id: P3, reason: "No show twice" };
    expect(code(await call("host-remove-player", input, null))).toBe("unauthenticated");
    expect(code(await call("host-remove-player", input, STRANGER))).toBe("forbidden");
  });

  it("refuses removing the host and attended players", async () => {
    expect(code(await call("host-remove-player", { session_id: PAID, user_id: HOST, reason: "test", confirm: true }, ADMIN))).toBe("cannot_remove_host");
    expect(code(await call("host-remove-player", { session_id: PAID, user_id: P2, reason: "test", confirm: true }, HOST))).toBe("already_attended");
    expect(db.writes).toEqual([]);
  });

  it("paid player without refund_owed → confirmation_required, no write", async () => {
    const r = await call("host-remove-player", { session_id: PAID, user_id: P1, reason: "Behaviour", confirm: true }, HOST);
    expect(r.isError).toBeUndefined();
    expect(body(r).confirmation_required).toBe(true);
    expect(body(r).question).toMatch(/refund_owed/);
    expect(body(r).would_remove.player.display_name).toBe("Ali");
    expect(JSON.stringify(r)).not.toContain("+6012");
    expect(db.writes).toEqual([]);
  });

  it("confirmed removal with refund_owed records ledger, never moves money, notifies neutrally", async () => {
    const r = await call("host-remove-player", { session_id: PAID, user_id: P1, reason: "Behaviour", refund_owed: true, confirm: true }, HOST);
    expect(r.isError, JSON.stringify(r)).toBeUndefined();
    expect(db.tables.session_participants.find((p) => p.id === "sp-1")!.status).toBe("kicked");
    const ev = db.writes.find((w) => w.table === "payment_refund_events");
    expect(ev!.payload).toMatchObject({ action: "manual_host_refund", payment_id: "pp-1", amount_cents: 1500 });
    expect(db.tables.participant_payments[0].status).toBe("refund_requested");
    const releases = db.rpc.filter(
      (c) => c.fn === "release_session_participant_and_promote_waitlist",
    );
    expect(releases).toHaveLength(1);
    expect(releases[0].params).toEqual({
      p_session_id: PAID,
      p_user_id: P1,
      p_actor_id: HOST,
      p_action: "host_kick",
      p_rsvp_at: expect.any(String),
    });
    expect(db.rpc.some((c) => c.fn === "promote_next_waitlist_player")).toBe(false);
    expect(body(r)).toMatchObject({
      removed: true,
      promoted_from_waitlist: true,
      refund: { recorded: true, money_moved: false },
    });
    expect(db.tables.session_participants.find((p) => p.id === "sp-w")!.status).toBe("joined");
    const promotedNotes = enqueueNotification.mock.calls.filter(
      ([args]) => args.type === "waitlist_promoted",
    );
    expect(promotedNotes).toHaveLength(1);
    expect(promotedNotes[0][0].userId).toBe(W1);
    expect(executeRefundOrder).not.toHaveBeenCalled();
    const removedNote = enqueueNotification.mock.calls.find((c: any[]) => c[0].type === "session_removed")![0] as any;
    expect(removedNote.userId).toBe(P1);
    expect(removedNote.body).not.toContain("Behaviour");
    expect(db.writes.find((w) => w.table === "store_audit_log")!.payload.action).toBe("mcp.host_remove_player");
  });

  it("does not claim or notify a stale preview waiter when the atomic receipt reports no promotion", async () => {
    // The initial preview sees W1 on the waitlist. Simulate another transition
    // joining W1 before this RPC returns its authoritative null promotion.
    releaseFixture = { promotedUserId: null, concurrentlyJoinedUserId: W1 };
    const r = await call(
      "host-remove-player",
      {
        session_id: PAID,
        user_id: P3,
        reason: "No show twice",
        confirm: true,
      },
      HOST,
    );
    expect(r.isError, JSON.stringify(r)).toBeUndefined();
    expect(body(r)).toMatchObject({ removed: true, promoted_from_waitlist: false });
    expect(db.tables.session_participants.find((p) => p.id === "sp-3")!.status).toBe("kicked");
    expect(db.tables.session_participants.find((p) => p.id === "sp-w")!.status).toBe("joined");
    expect(
      db.rpc.filter((c) => c.fn === "release_session_participant_and_promote_waitlist"),
    ).toHaveLength(1);
    expect(db.rpc.some((c) => c.fn === "promote_next_waitlist_player")).toBe(false);
    expect(
      enqueueNotification.mock.calls.filter(([args]) => args.type === "waitlist_promoted"),
    ).toHaveLength(0);
    expect(
      db.writes.filter(
        (w) => w.table === "attendance_audit_log" && w.payload.action === "waitlist_promote",
      ),
    ).toHaveLength(0);
    const removedNotes = enqueueNotification.mock.calls.filter(
      ([args]) => args.type === "session_removed",
    );
    expect(removedNotes).toHaveLength(1);
    expect(removedNotes[0][0].userId).toBe(P3);
    expect(
      db.writes.find((w) => w.table === "store_audit_log")!.payload.after.promoted_participant_id,
    ).toBeNull();
  });

  it("dry_run writes nothing", async () => {
    await call("host-remove-player", { session_id: PAID, user_id: P3, reason: "test", dry_run: true }, HOST);
    expect(db.writes).toEqual([]);
  });
});

describe("host_delete_session", () => {
  it("refuses when other participants or payments exist", async () => {
    const r = await call("host-delete-session", { session_id: PAID, confirm: true }, HOST);
    expect(code(r)).toBe("has_history");
    expect(r.structuredContent.error.message).toContain("host_cancel_session");
    db.tables.session_participants = db.tables.session_participants.filter((p) => p.session_id !== PAID || p.user_id === HOST);
    expect(code(await call("host-delete-session", { session_id: PAID, confirm: true }, HOST))).toBe("has_history");
    expect(db.tables.sessions.some((s) => s.id === PAID)).toBe(true);
  });

  it("refuses a started session and strangers", async () => {
    db.tables.sessions.find((s) => s.id === EMPTY)!.start_at = inDays(-1);
    expect(code(await call("host-delete-session", { session_id: EMPTY, confirm: true }, HOST))).toBe("has_history");
    expect(code(await call("host-delete-session", { session_id: EMPTY, confirm: true }, STRANGER))).toBe("forbidden");
  });

  it("deletes an unused future session only after confirm, audit first", async () => {
    const preview = await call("host-delete-session", { session_id: EMPTY }, HOST);
    expect(body(preview).confirmation_required).toBe(true);
    expect(db.writes).toEqual([]);
    const r = await call("host-delete-session", { session_id: EMPTY, confirm: true }, HOST);
    expect(r.isError, JSON.stringify(r)).toBeUndefined();
    const auditIdx = db.writes.findIndex((w) => w.table === "store_audit_log");
    const delIdx = db.writes.findIndex((w) => w.table === "sessions" && w.op === "delete");
    expect(auditIdx).toBeGreaterThanOrEqual(0);
    expect(auditIdx).toBeLessThan(delIdx);
    expect(db.writes[auditIdx].payload.after.snapshot.title).toBe("Friday Futsal");
    expect(db.tables.sessions.some((s) => s.id === EMPTY)).toBe(false);
  });
});

describe("host_mark_refund", () => {
  it("records the obligation once (idempotent) and never moves money", async () => {
    const a = await call("host-mark-refund", { session_id: PAID, user_id: P1, reason: "Left early, ok" }, HOST);
    expect(body(a).money_moved).toBe(false);
    db.tables.participant_payments[0].status = "approved";
    const b = await call("host-mark-refund", { session_id: PAID, user_id: P1, reason: "Left early, ok" }, HOST);
    expect(body(b).already_recorded).toBe(true);
    expect(db.writes.filter((w) => w.table === "payment_refund_events")).toHaveLength(1);
    expect(code(await call("host-mark-refund", { session_id: PAID, user_id: P1, reason: "x y z" }, STRANGER))).toBe("forbidden");
  });
});

describe("store order tools reject non-staff", () => {
  const CASES: Array<[string, any]> = [
    ["store-list-orders", { limit: 20 }],
    ["store-get-order", { order_id: ORDER }],
    ["store-update-order-status", { order_id: ORDER, status: "packed", confirm: true }],
    ["store-refund-order", { order_id: ORDER, reason: "damaged", confirm: true }],
    ["store-sales-report", { group_by: "day" }],
    ["store-bulk-update-products", { product_ids: [PROD], set: { price_cents: 100 }, confirm: true }],
  ];
  for (const [f, input] of CASES) {
    it(`${f}: unauthenticated + non-staff refused, no writes`, async () => {
      expect(code(await call(f, input, null))).toBe("unauthenticated");
      expect(code(await call(f, input, HOST))).toBe("forbidden");
      expect(db.writes).toEqual([]);
      expect(updateOrderStatusCore).not.toHaveBeenCalled();
      expect(executeRefundOrder).not.toHaveBeenCalled();
    });
  }
});

describe("store orders", () => {
  it("list masks email/phone and never returns the street address", async () => {
    const r = await call("store-list-orders", { limit: 20 }, STAFF);
    const o = body(r).orders[0];
    expect(o.customer.email).not.toBe("buyer@example.com");
    expect(o.customer.phone).not.toContain("8887");
    expect(o.ship_to).toEqual({ city: "Shah Alam", postcode: "40000", country: "MY" });
    expect(JSON.stringify(r)).not.toContain("Jalan Rahsia");
    expect(o.item_count).toBe(2);
    expect(o.payment).toEqual({ provider: "hitpay", status: "succeeded" });
  });

  it("update status: preview shows current→next; confirm calls updateOrderStatusCore", async () => {
    const p = await call("store-update-order-status", { order_id: ORDER, status: "packed" }, STAFF);
    expect(body(p).would_update).toMatchObject({ from: "paid", to: "packed" });
    expect(updateOrderStatusCore).not.toHaveBeenCalled();
    expect(code(await call("store-update-order-status", { order_id: ORDER, status: "pending", confirm: true }, STAFF))).toBe("invalid_transition");
    await call("store-update-order-status", { order_id: ORDER, status: "shipped", confirm: true }, STAFF);
    expect(updateOrderStatusCore).not.toHaveBeenCalled(); // paid→shipped is illegal
    await call("store-update-order-status", { order_id: ORDER, status: "packed", tracking_number: "T1", confirm: true }, STAFF);
    expect(updateOrderStatusCore).toHaveBeenCalledTimes(1);
    expect((updateOrderStatusCore.mock.calls[0] as any[])[1]).toMatchObject({ id: ORDER, status: "packed", tracking_number: "T1" });
  });

  it("refund passes the mcp idempotency key, reports UNVERIFIED verbatim, never touches HITPAY_MODE", async () => {
    const preview = await call("store-refund-order", { order_id: ORDER, amount: 2000, reason: "damaged" }, STAFF);
    expect(body(preview).would_refund.idempotency_key).toBe(`mcp:${ORDER}:2000`);
    expect(executeRefundOrder).not.toHaveBeenCalled();
    // 025 S004: the confirm must present the token the preview returned.
    const r = await call(
      "store-refund-order",
      { order_id: ORDER, amount: 2000, reason: "damaged", confirm: true, confirm_token: body(preview).refund_token },
      STAFF,
    );
    expect(executeRefundOrder).toHaveBeenCalledTimes(1);
    expect((executeRefundOrder.mock.calls[0] as any[])[0]).toMatchObject({ orderId: ORDER, amount: 2000, idempotencyKey: `mcp:${ORDER}:2000` });
    expect((executeRefundOrder.mock.calls[0] as any[])[0]).not.toHaveProperty("rail");
    expect(body(r).status).toBe("UNVERIFIED");
    expect(process.env.HITPAY_MODE).toBeUndefined();
    const fullPreview = await call("store-refund-order", { order_id: ORDER, reason: "full" }, STAFF);
    await call(
      "store-refund-order",
      { order_id: ORDER, reason: "full", confirm: true, confirm_token: body(fullPreview).refund_token },
      STAFF,
    );
    expect((executeRefundOrder.mock.calls[1] as any[])[0].idempotencyKey).toBe(`mcp:${ORDER}:full`);
    const src = readFileSync("src/lib/store-order-ops.server.ts", "utf8");
    expect(src).not.toMatch(/HITPAY_MODE\s*=/);
  });

  it("store tools read through the guard's service client, never the caller's", () => {
    // Covering evidence for catalogue-consumers-converted: `sb` is destructured from guardStore's result.
    const src = readFileSync("src/lib/store-order-ops.server.ts", "utf8");
    expect(src).toContain("sb: supabaseServiceRole() as any");
    expect(src).toContain("const { sb } = g;");
  });

  it("rejects reversed or unparseable report windows before database RPC reads", async () => {
    const reversed = await call("store-sales-report", {
      from: "2026-10-31T00:00:00Z", to: "2026-09-01T00:00:00Z", group_by: "day",
    }, STAFF);
    expect(code(reversed)).toBe("invalid_input");
    const feb30 = await call("store-sales-report", {
      from:"2025-02-30T00:00:00Z", to:"2026-10-01T00:00:00Z", group_by:"day",
    }, STAFF);
    expect(code(feb30)).toBe("invalid_input");
    const unzoned = await call("store-sales-report", {
      from:"2026-09-01T00:00:00", to:"2026-10-01T00:00:00Z", group_by:"day",
    }, STAFF);
    expect(code(unzoned)).toBe("invalid_input");
    expect(db.rpc.filter((r) => r.fn === "store_merchandise_sales_snapshot_v1")).toHaveLength(0);
  });

  it("uses explicit half-open order-created windows and rejects timezone-less client dates", async () => {
    const base = db.tables.orders[0];
    const boundary = "2026-10-01T02:00:00Z";
    db.tables.orders.push({
      ...base, id:"live-boundary", created_at:boundary, payment_mode:"live", total_cents:2500,
      order_items:[{product_id:"p1",variant_id:"v1",product_title:"Jersey",quantity:1,unit_price_cents:2000}],
      order_entitlements:[],
    });
    db.tables.payments.push({
      id:"cap-boundary",order_id:"live-boundary",provider:"hitpay",provider_ref:"hp_boundary",
      status:"succeeded",amount_cents:2500,currency:"MYR",created_at:"2026-10-01T02:00:01Z",
    });
    const before = await call("store-sales-report", {
      from:"2026-09-01T00:00:00Z",to:boundary,group_by:"day",
    }, STAFF);
    expect(body(before).message).toMatch(/no live merchandise/i);
    const after = await call("store-sales-report", {
      from:boundary,to:"2026-10-31T00:00:00Z",group_by:"day",
    }, STAFF);
    expect(body(after).totals[0]).toMatchObject({orders:1,revenue_cents:2500});
    const unzoned = await call("store-sales-report", {
      from:"2026-10-01T02:00:00",to:"2026-10-31T00:00:00Z",group_by:"day",
    }, STAFF);
    expect(code(unzoned)).toBe("invalid_input");
  });

  it("refuses to label paid-status merchandise as captured revenue without a confirmed payment", async () => {
    const base = db.tables.orders[0];
    db.tables.orders.push({
      ...base, id: "live-no-capture", payment_mode: "live",
      total_cents: 2500, order_items: [{ product_title: "Jersey", quantity: 1, unit_price_cents: 2500 }],
      order_entitlements: [],
    });
    const r = await call("store-sales-report", {
      from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day",
    }, STAFF);
    expect(code(r)).toBe("report_capture_unverified");
    expect(JSON.stringify(r)).not.toContain('"revenue_cents"');
  });

  it("sales report excludes sandbox and entitlement-only orders from live merchandise GMV", async () => {
    // The default fixture is a paid sandbox jersey order; it MUST NOT appear
    // in real-money sales reports. A live Flex entitlement with no merchandise
    // must also stay in competition finance rather than the Store report.
    const base = db.tables.orders[0];
    db.tables.orders.push(
      {
        ...base,
        id: "live-merchandise",
        payment_mode: "live",
        total_cents: 2500,
        order_items: [
          {
            id: "live-line",
            product_id: PROD,
            product_title: "Jersey",
            quantity: 1,
            unit_price_cents: 2000,
            variant_id: "v1",
          },
        ],
      },
      { ...base, id: "live-flex-entitlement", payment_mode: "live", total_cents: 6000, order_items: [], order_entitlements: [{ id: "flex-entitlement" }] },
      { ...base, id: "live-mixed-order", payment_mode: "live", total_cents: 8500,
        order_items: [{ product_title: "Jersey", quantity: 1, unit_price_cents: 2000 }],
        order_entitlements: [{ id: "flex-plus-merchandise" }] },
      { ...base, id: "free-claim", payment_mode: "free", total_cents: 0, order_items: [{ product_title: "PDF", quantity: 1, unit_price_cents: 0 }] },
    );
    db.tables.payments.push({
      id: "hp-live", order_id: "live-merchandise", provider: "hitpay", provider_ref: "hp_live",
      status: "succeeded", amount_cents: 2500, currency: "MYR", created_at: "2026-10-01T02:01:00Z",
    });
    const input = { from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z" };
    const r = await call("store-sales-report", { ...input, group_by: "product" }, STAFF);
    expect(body(r).totals).toEqual([{
      currency: "MYR", orders: 1, revenue_cents: 2500,
      captured_gross_cents: 2500, confirmed_refunds_cents: 0,
    }]);
    expect(body(r).groups[0]).toMatchObject({
      key: PROD,
      product_title: "Jersey",
      units: 1,
      line_value_cents: 2000,
    });
    expect(body(r).groups[0]).not.toHaveProperty("revenue_cents");
    const day = await call("store-sales-report", { ...input, group_by: "day" }, STAFF);
    expect(body(day).totals).toEqual([{
      currency: "MYR", orders: 1, revenue_cents: 2500,
      captured_gross_cents: 2500, confirmed_refunds_cents: 0,
    }]);
    expect(body(day).excluded_mixed_orders).toBe(1);
    db.tables.orders.find((o: any) => o.id === "live-merchandise")!.status = "pending";
    const conflict = await call("store-sales-report", { ...input, group_by: "day" }, STAFF);
    expect(code(conflict)).toBe("report_capture_unverified"); // a captured pending order cannot silently vanish
    db.tables.payments.find((p: Row) => p.id === "hp-live")!.status = "pending";
    const empty = await call("store-sales-report", { ...input, group_by: "day" }, STAFF);
    expect(body(empty).message).toMatch(/no live merchandise/i);
    expect(body(empty).excluded_unpaid_orders).toBe(1);
  });

  it("reports capture-matched gross, verified refunds and NET without counting unresolved refunds", async () => {
    const base = db.tables.orders[0];
    db.tables.orders.push({
      ...base, id: "refund-merchandise", payment_mode: "live",
      total_cents: 2500,
      order_items: [{ id:"line-r",product_title:"Jersey",quantity:1,unit_price_cents:2000 }],
      order_entitlements: [],
    });
    db.tables.payments.push({
      id:"cap-r",order_id:"refund-merchandise",provider:"hitpay",provider_ref:"hp_refund_fixture",
      status:"succeeded",amount_cents:2500,currency:"MYR",created_at:"2026-10-01T02:01:00Z",
    });
    db.tables.refund_requests = [{
      id:"refund-r",order_id:"refund-merchandise",payment_id:"cap-r",rail_id:"hitpay-online",
      status:"refunded",amount_cents:500,provider_ref:"rf_fixture",
    }];
    const input = { from:"2026-09-01T00:00:00Z",to:"2026-10-31T00:00:00Z",group_by:"day" as const };
    const partial = await call("store-sales-report",input,STAFF);
    expect(body(partial).totals).toEqual([{
      currency:"MYR",orders:1,revenue_cents:2000,captured_gross_cents:2500,confirmed_refunds_cents:500,
    }]);
    db.tables.refund_requests[0].status = "UNVERIFIED";
    const unknown = await call("store-sales-report",input,STAFF);
    expect(code(unknown)).toBe("report_capture_unverified");
    expect(JSON.stringify(unknown)).not.toContain('"revenue_cents"');
    db.tables.refund_requests[0].status = "refunded";
    db.tables.refund_requests[0].amount_cents = 2500;
    db.tables.orders.find((o: Row) => o.id === "refund-merchandise")!.status = "refunded";
    db.tables.payments.find((p: Row) => p.id === "cap-r")!.status = "refunded";
    const fully = await call("store-sales-report",input,STAFF);
    expect(body(fully).totals).toEqual([{
      currency:"MYR",orders:1,revenue_cents:0,captured_gross_cents:2500,confirmed_refunds_cents:2500,
    }]);
  });

  it("fails closed if a prospective live order's merchandise/entitlement classification is unavailable", async () => {
    const { order_entitlements: _unknown, ...missingClassification } = db.tables.orders[0];
    db.tables.orders.push({ ...missingClassification, id: "legacy-unknown", payment_mode: "live", total_cents: 2500 });
    const r = await call("store-sales-report", {
      from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day",
    }, STAFF);
    expect(code(r)).toBe("report_classification_unavailable");
    expect(JSON.stringify(r)).not.toContain("revenue_cents");
  });

  it("refuses to present capped revenue as a complete store report", async () => {
    const base = db.tables.orders[0];
    db.tables.orders = Array.from({ length: 5001 }, (_, index) => ({
      ...base,
      id: `live-${index}`,
      payment_mode: "live",
      total_cents: 2500,
      order_items: [{ product_title: "Jersey", quantity: 1, unit_price_cents: 2000 }],
    }));
    const r = await call("store-sales-report", {
      from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day",
    }, STAFF);
    expect(code(r)).toBe("report_incomplete");
    expect(JSON.stringify(r)).not.toContain("revenue_cents");
  });

  it("accepts exactly 5000 complete atomic rows without being clipped by a REST row cap", async () => {
    const base = db.tables.orders[0];
    db.tables.orders = Array.from({ length: 5000 }, (_, index) => ({
      ...base, id: `live-${index}`, payment_mode: "live", total_cents: 2500,
    }));
    db.tables.payments = db.tables.orders.map((order: Row, index: number) => ({
      id: `cap-${index}`, order_id: order.id, provider: "hitpay",
      provider_ref: `hp_${index}`, status: "succeeded",
      amount_cents: 2500, currency: "MYR", created_at: "2026-10-01T02:01:00Z",
    }));
    const input = { from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day" as const };
    const complete = await call("store-sales-report", input, STAFF);
    expect(body(complete).totals).toEqual([{
      currency: "MYR", orders: 5000, revenue_cents: 12500000,
      captured_gross_cents: 12500000, confirmed_refunds_cents: 0,
    }]);
    db.serverRowCap = 1000;
    // PostgREST REST list cap does not clip an atomic jsonb RPC payload.
    const notClipped = await call("store-sales-report", input, STAFF);
    expect(body(notClipped).totals).toEqual([{
      currency: "MYR", orders: 5000, revenue_cents: 12500000,
      captured_gross_cents: 12500000, confirmed_refunds_cents: 0,
    }]);
  });

  it("keeps atomic merchandise rows complete despite a lower REST embed cap", async () => {
    const base = db.tables.orders[0];
    db.tables.orders.push({
      ...base, id: "live-multi-line", payment_mode: "live", total_cents: 4500,
      order_items: [
        {
          id: "line-a",
          product_id: PROD,
          variant_id: "v1",
          product_title: "Jersey",
          quantity: 1,
          unit_price_cents: 2000,
        },
        {
          id: "line-b",
          product_id: PROD,
          variant_id: "v2",
          product_title: "Jersey",
          quantity: 1,
          unit_price_cents: 2500,
        },
      ],
    });
    db.tables.payments.push({
      id: "hp-multiline", order_id: "live-multi-line", provider: "hitpay",
      provider_ref: "hp_m", status: "succeeded", amount_cents: 4500,
      currency: "MYR", created_at: "2026-10-01T02:01:00Z",
    });
    const input = { from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "product" as const };
    const complete = await call("store-sales-report", input, STAFF);
    expect(body(complete).groups).toHaveLength(1);
    expect(body(complete).groups[0]).toMatchObject({
      key: PROD,
      orders: 1,
      units: 2,
      line_value_cents: 4500,
    });
    db.embeddedItemsCap = 1;
    // Unlike a PostgREST embed, the SQL jsonb_agg is computed in the same
    // PostgreSQL statement and is not truncated by a REST child-row cap.
    const stillComplete = await call("store-sales-report", input, STAFF);
    expect(body(stillComplete).groups).toHaveLength(1);
  });

  it("fails closed when atomic snapshot RPC errors or returns malformed data", async () => {
    const input = { from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day" as const };
    snapshotFault = "error";
    expect(code(await call("store-sales-report", input, STAFF))).toBe("read_failed");
    snapshotFault = "invalid";
    expect(code(await call("store-sales-report", input, STAFF))).toBe("report_incomplete");
    snapshotFault = null;
    // No live rows in this fixture: an empty verified snapshot is a legitimate
    // empty report, distinct from a missing/failed snapshot.
    expect(body(await call("store-sales-report", input, STAFF)).message).toMatch(/no live merchandise/i);
    expect(db.writes).toEqual([]);
  });

  it.each([
    ["created_at", "2026-02-30T02:00:00Z"],
    ["created_at", "2026-10-01T02:00:00"],
    ["statement_at", "2026-02-30T02:00:00Z"],
    ["statement_at", "2026-10-01T02:00:00"],
  ] as const)(
    "sales handler rejects invalid %s timestamp %s before returning totals",
    async (field, value) => {
      const { order } = addVerifiedLiveSale();
      transformSnapshot = (snapshot) =>
        field === "statement_at"
          ? { ...snapshot, statement_at: value }
          : {
              ...snapshot,
              rows: snapshot.rows.map((row: Row) =>
                row.id === order.id ? { ...row, created_at: value } : row,
              ),
            };
      // A wide cohort keeps February 30's JS-normalized March date in range;
      // rejection must validate the actual calendar date, not just the range.
      const r = await call(
        "store-sales-report",
        {
          from: "2026-01-01T00:00:00Z",
          to: "2026-12-31T00:00:00Z",
          group_by: "day",
        },
        STAFF,
      );
      expect(code(r)).toBe("report_incomplete");
      expect(r.isError).toBe(true);
      expect(r.structuredContent.sales_report).toBeUndefined();
      expect(JSON.stringify(r)).not.toMatch(
        /revenue_cents|captured_gross_cents|confirmed_refunds_cents/,
      );
      expect(db.writes).toEqual([]);
    },
  );

  it.each(["2026-08-31T23:59:59.999999Z", "2026-10-31T00:00:00Z"])(
    "sales handler rejects a returned snapshot row outside the half-open cohort: %s",
    async (createdAt) => {
      const { order } = addVerifiedLiveSale();
      // Inject after the fake SQL selection, so this tests validation of the
      // returned RPC envelope rather than the fixture's own date filter.
      transformSnapshot = (snapshot) => ({
        ...snapshot,
        rows: snapshot.rows.map((row: Row) =>
          row.id === order.id ? { ...row, created_at: createdAt } : row,
        ),
      });
      const r = await call("store-sales-report", reportWindow, STAFF);
      expect(code(r)).toBe("report_incomplete");
      expect(r.structuredContent.sales_report).toBeUndefined();
      expect(JSON.stringify(r)).not.toContain("revenue_cents");
      expect(db.writes).toEqual([]);
    },
  );

  // The reconciliation suite exhaustively covers business combinations.
  // These representative failures verify that the real MCP handler preserves
  // its error contract and never emits a partial successful financial report.
  it.each([
    ["missing payment rows", "report_incomplete", (row: Row) => ({ ...row, payment_rows: [] })],
    [
      "duplicate captured payment",
      "report_capture_unverified",
      (row: Row) => ({
        ...row,
        payment_rows: [row.payment_rows[0], { ...row.payment_rows[0] }],
        payment_count: 2,
      }),
    ],
    ["missing refund rows", "report_incomplete", (row: Row) => ({ ...row, refund_rows: [] })],
    [
      "duplicate refund identity",
      "report_capture_unverified",
      (row: Row) => ({
        ...row,
        refund_rows: [row.refund_rows[0], { ...row.refund_rows[0] }],
        refund_count: 2,
      }),
    ],
  ] as const)(
    "sales handler preserves %s refusal without partial totals",
    async (_label, expectedCode, corrupt) => {
      const { order, payment } = addVerifiedLiveSale();
      db.tables.refund_requests = [
        {
          id: "handler-refund",
          order_id: order.id,
          payment_id: payment.id,
          rail_id: "hitpay-online",
          status: "refunded",
          amount_cents: 500,
          provider_ref: "rf_handler",
        },
      ];
      transformSnapshot = (snapshot) => ({
        ...snapshot,
        rows: snapshot.rows.map((row: Row) => (row.id === order.id ? corrupt(row) : row)),
      });
      const r = await call("store-sales-report", reportWindow, STAFF);
      expect(code(r)).toBe(expectedCode);
      expect(r.isError).toBe(true);
      expect(r.structuredContent.sales_report).toBeUndefined();
      expect(JSON.stringify(r)).not.toMatch(
        /revenue_cents|captured_gross_cents|confirmed_refunds_cents/,
      );
      expect(db.writes).toEqual([]);
    },
  );

  it("groups captures across the MYT midnight boundary while keeping each currency separate", async () => {
    addVerifiedLiveSale({ created_at: "2026-10-01T15:59:59.999Z" });
    addVerifiedLiveSale({
      id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc3",
      created_at: "2026-10-01T16:00:00Z",
    });
    addVerifiedLiveSale({
      id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc4",
      created_at: "2026-10-01T16:00:00Z",
      currency: "SGD",
    });

    const dayResult = await call("store-sales-report", reportWindow, STAFF);
    expect(dayResult.isError, JSON.stringify(dayResult)).toBeUndefined();
    const day = body(dayResult);
    expect(day.totals).toHaveLength(2);
    expect(day.totals).toEqual(
      expect.arrayContaining([
        {
          currency: "MYR",
          orders: 2,
          revenue_cents: 10000,
          captured_gross_cents: 10000,
          confirmed_refunds_cents: 0,
        },
        {
          currency: "SGD",
          orders: 1,
          revenue_cents: 5000,
          captured_gross_cents: 5000,
          confirmed_refunds_cents: 0,
        },
      ]),
    );
    expect(day.groups).toHaveLength(3);
    expect(day.groups).toEqual(
      expect.arrayContaining([
        { key: "2026-10-01", currency: "MYR", orders: 1, units: 2, revenue_cents: 5000 },
        { key: "2026-10-02", currency: "MYR", orders: 1, units: 2, revenue_cents: 5000 },
        { key: "2026-10-02", currency: "SGD", orders: 1, units: 2, revenue_cents: 5000 },
      ]),
    );
    const productResult = await call(
      "store-sales-report",
      { ...reportWindow, group_by: "product" },
      STAFF,
    );
    expect(productResult.isError, JSON.stringify(productResult)).toBeUndefined();
    const product = body(productResult);
    expect(product.totals).toEqual(day.totals);
    expect(product.groups).toHaveLength(2);
    expect(product.groups).toEqual(
      expect.arrayContaining([
        {
          key: PROD,
          product_title: "Jersey",
          currency: "MYR",
          orders: 2,
          units: 4,
          line_value_cents: 9000,
        },
        {
          key: PROD,
          product_title: "Jersey",
          currency: "SGD",
          orders: 1,
          units: 2,
          line_value_cents: 4500,
        },
      ]),
    );
    expect(product.groups.every((group: Row) => !("revenue_cents" in group))).toBe(true);
    expect(db.writes).toEqual([]);
  });

  it("sanitizes an unexpected sales snapshot exception instead of returning success", async () => {
    transformSnapshot = () => {
      throw new Error("PRIVATE_SNAPSHOT_BACKEND_DETAIL");
    };
    const r = await call("store-sales-report", reportWindow, STAFF);
    expect(code(r)).toBe("read_failed");
    expect(r.isError).toBe(true);
    expect(r.structuredContent.sales_report).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain("PRIVATE_SNAPSHOT_BACKEND_DETAIL");
    expect(db.writes).toEqual([]);
  });

  it("treats invalid live merchandise amounts and quantities as incomplete, never as zero revenue", async () => {
    const base = db.tables.orders[0];
    const item = { product_title: "Jersey", quantity: 1, unit_price_cents: 1500 };
    const invalid = { ...base, id: "bad-live", payment_mode: "live", total_cents: null, order_items: [item] };
    db.tables.orders.push(invalid);
    const input = { from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day" as const };
    expect(code(await call("store-sales-report", input, STAFF))).toBe("report_classification_unavailable");
    invalid.total_cents = 2000 as any;
    invalid.order_items = [{ ...item, quantity: 0 }];
    expect(code(await call("store-sales-report", input, STAFF))).toBe("report_classification_unavailable");
    invalid.order_items = [{ ...item, quantity: 1, unit_price_cents: null as any }];
    expect(code(await call("store-sales-report", input, STAFF))).toBe("report_classification_unavailable");
  });

  it("excludes historical uppercase sandbox/free modes and holds legacy null OUT of captured revenue", async () => {
    const base = db.tables.orders[0];
    db.tables.orders.push(
      { ...base, id: "upper-sandbox", payment_mode: "SANDBOX", total_cents: 5000 },
      { ...base, id: "upper-free", payment_mode: "FREE", total_cents: 5000 },
      { ...base, id: "legacy-null", payment_mode: null, total_cents: 2500 },
    );
    const r = await call("store-sales-report", {
      from: "2026-09-01T00:00:00Z", to: "2026-10-31T00:00:00Z", group_by: "day",
    }, STAFF);
    expect(body(r).totals).toBeUndefined();
    expect(body(r).excluded_unclassified_orders).toBe(1);
    expect(body(r).message).toMatch(/no live merchandise/i);
  });

  it("bulk update goes through the product authority and skips catalog-truth failures", async () => {
    const plan = await call("store-bulk-update-products", { product_ids: [PROD], set: { compare_at_cents: 100 } }, STAFF);
    expect(body(plan).plan[0].will_apply).toBe(false);
    // 025 S003: the apply must present the plan_hash the preview returned.
    const set = { price_cents: 9900, tags_add: ["futsal"] };
    const preview = await call("store-bulk-update-products", { product_ids: [PROD], set }, STAFF);
    const r = await call(
      "store-bulk-update-products",
      { product_ids: [PROD], set, confirm: true, plan_hash: body(preview).plan_hash },
      STAFF,
    );
    expect(body(r).applied).toBe(1);
    expect(authority.updateProductDraft).toHaveBeenCalledWith(
      expect.objectContaining({ id: PROD, price_cents: 9900, metadata: { seo_keywords: ["futsal"] } }),
      expect.anything(),
    );
    expect(db.writes.filter((w) => w.table === "products")).toEqual([]);
  });
});
