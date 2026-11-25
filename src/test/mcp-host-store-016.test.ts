/**
 * Spec 016 FR-016-12 / FR-016-20 — host + store MCP tools.
 *
 * A small in-memory Supabase fake stands in for both the user-scoped and the
 * service-role client so guards, dry runs and refusals are exercised through
 * the real tool handlers (no network).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
type Write = { table: string; op: "insert" | "update" | "upsert" | "delete"; payload: any };

const db: {
  tables: Record<string, Row[]>;
  roles: Record<string, string[]>;
  writes: Write[];
  rpcCalls: Array<{ fn: string; params: any }>;
} = { tables: {}, roles: {}, writes: [], rpcCalls: [] };

let idSeq = 0;

function matches(row: Row, filters: Array<(r: Row) => boolean>) {
  return filters.every((f) => f(row));
}

function builder(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: any = null;
  let head = false;
  let scalarColumns: string[] | null = null;
  let limitN: number | null = null;
  let mode: "many" | "single" | "maybe" = "many";

  const run = () => {
    const rows = db.tables[table] ?? (db.tables[table] = []);
    if (op === "insert" || op === "upsert") {
      const list = (Array.isArray(payload) ? payload : [payload]).map((p: Row) => ({
        id: p.id ?? `gen-${++idSeq}`,
        ...p,
      }));
      db.writes.push({ table, op, payload });
      rows.push(...list);
      return { data: list, error: null };
    }
    const hit = rows.filter((r) => matches(r, filters));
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
    const out = limitN != null ? hit.slice(0, limitN) : hit;
    if (head) return { data: null, error: null, count: hit.length };
    // Model scalar column projection, so contact fields outside the requested
    // profile projection cannot accidentally become the API response.
    const selected =
      scalarColumns === null
        ? out
        : out.map((row) =>
            Object.fromEntries(scalarColumns!.map((column) => [column, row[column]])),
          );
    return { data: selected, error: null, count: hit.length };
  };

  const finish = () => {
    const res = run();
    if (mode === "many") return res;
    const list = (res.data ?? []) as Row[];
    if (mode === "single" && list.length !== 1)
      return { data: null, error: { message: "not exactly one row" } };
    return { data: list[0] ?? null, error: null };
  };

  const b: any = {
    select: (cols?: string, opts?: { head?: boolean; count?: "exact" }) => {
      const columns = cols?.split(",").map((column) => column.trim());
      scalarColumns = columns?.every((column) => /^[a-z_]+$/i.test(column)) ? columns : null;
      if (opts?.head) head = true;
      return b;
    },
    insert: (p: any) => ((op = "insert"), (payload = p), b),
    upsert: (p: any) => ((op = "upsert"), (payload = p), b),
    update: (p: any) => ((op = "update"), (payload = p), b),
    delete: () => ((op = "delete"), b),
    eq: (c: string, v: any) => (filters.push((r) => r[c] === v), b),
    neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), b),
    in: (c: string, vs: any[]) => (filters.push((r) => vs.includes(r[c])), b),
    gte: (c: string, v: any) => (filters.push((r) => String(r[c]) >= String(v)), b),
    like: (c: string, pat: string) => {
      const prefix = pat.replace(/%$/, "");
      filters.push((r) => String(r[c] ?? "").startsWith(prefix));
      return b;
    },
    ilike: () => b,
    order: () => b,
    limit: (n: number) => ((limitN = n), b),
    single: () => ((mode = "single"), Promise.resolve(finish())),
    maybeSingle: () => ((mode = "maybe"), Promise.resolve(finish())),
    then: (resolve: any, reject: any) => Promise.resolve(finish()).then(resolve, reject),
  };
  return b;
}

function fakeClient() {
  return {
    from: (t: string) => builder(t),
    rpc: (fn: string, params: any) => {
      db.rpcCalls.push({ fn, params });
      if (fn === "has_role") {
        return Promise.resolve({
          data: (db.roles[params._user_id] ?? []).includes(params._role),
          error: null,
        });
      }
      if (fn === "get_session_checkin_code") {
        return Promise.resolve({ data: { code: "AB12CD", step_ends_at: "2030-01-01T00:00:15Z" }, error: null });
      }
      if (fn === "confirm_store_product_mutation") {
        // 021 converge T067: the confirm RPC applies the patch and writes one audit row keyed by the idempotency key.
        const p = (db.tables.products ?? []).find((r) => r.id === params.p_product_id);
        if (!p) return Promise.resolve({ data: null, error: { message: "not_found" } });
        Object.assign(p, params.p_patch ?? {});
        db.tables.store_audit_log = [
          ...(db.tables.store_audit_log ?? []),
          { id: `audit-${params.p_key}`, actor: params.p_actor, action: `mcp.${params.p_tool}`, entity: "products", entity_id: params.p_product_id, idempotency_key: params.p_key },
        ];
        db.writes.push({ table: "products", op: "update", payload: { rpc: fn, patch: params.p_patch } });
        return Promise.resolve({ data: { changed: true, audit_id: `audit-${params.p_key}` }, error: null });
      }
      if (fn === "unpublish_product_atomic") {
        const p = (db.tables.products ?? []).find((r) => r.id === params._product_id);
        if (p) Object.assign(p, { is_active: false, status: "draft", catalog_visible: false });
        db.writes.push({ table: "products", op: "update", payload: { rpc: fn } });
        return Promise.resolve({ data: { ok: !!p }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    storage: { from: () => ({ remove: () => Promise.resolve({}) }) },
  };
}

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => fakeClient()) }));

const enqueueMany = vi.fn(async (ids: string[]) => ({ sent: ids.length, skipped: 0 }));
vi.mock("@/lib/notify.server", () => ({ enqueueMany }));
const autoEmail = vi.fn(async () => ({ sent: 0, skipped: 0, failed: 0 }));
vi.mock("@/lib/email/session-auto-email.server", () => ({ autoEmailSessionParticipants: autoEmail }));
vi.mock("@/lib/product-article.functions", () => ({
  syncProductArticleVisibility: vi.fn(async () => ({ changed: 0 })),
}));

const HOST = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const STAFF = "44444444-4444-4444-8444-444444444444";
const P1 = "55555555-5555-4555-8555-555555555551";
const P2 = "55555555-5555-4555-8555-555555555552";
const FUTURE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const STARTED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const CANCELLED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const OTHER_HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const LIVE_PRODUCT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

const ctxFor = (userId: string | null) =>
  ({
    isAuthenticated: () => userId !== null,
    getUserId: () => userId,
    getToken: () => (userId ? `tok-${userId}` : undefined),
  }) as any;

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

function session(id: string, over: Row = {}): Row {
  return {
    id,
    host_id: HOST,
    title: "Friday Futsal",
    start_at: inDays(3),
    end_at: null,
    capacity: 10,
    fee_cents: 0,
    currency: "MYR",
    venue_name: "Arena",
    venue_address: "Jalan 1",
    description: "Weekly game",
    joins_locked: false,
    status: "scheduled",
    slug: "friday-futsal",
    visibility: "public",
    include_host: true,
    payment_qr_url: null,
    ...over,
  };
}

beforeEach(() => {
  idSeq = 0;
  enqueueMany.mockClear();
  autoEmail.mockClear();
  process.env.SUPABASE_URL = "https://proj.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pub";
  db.writes = [];
  db.rpcCalls = [];
  db.roles = { [ADMIN]: ["admin"], [STAFF]: ["store_manager"] };
  db.tables = {
    sessions: [
      session(FUTURE),
      session(STARTED, { start_at: inDays(-0.01), slug: "started" }),
      session(CANCELLED, { status: "cancelled", slug: "cancelled" }),
      session(OTHER_HOST, { host_id: STRANGER, slug: "other" }),
    ],
    session_participants: [
      {
        session_id: FUTURE,
        user_id: P1,
        status: "joined",
        joined_at: "2026-11-24T01:00:00.000000Z",
      },
      {
        session_id: FUTURE,
        user_id: P2,
        status: "joined",
        joined_at: "2026-11-24T01:01:00.000000Z",
      },
      {
        session_id: FUTURE,
        user_id: STRANGER,
        status: "waitlist",
        joined_at: "2026-11-24T01:02:00.000000Z",
      },
      {
        session_id: STARTED,
        user_id: P1,
        status: "joined",
        joined_at: "2026-11-24T01:00:00.000000Z",
      },
    ],
    profiles: [
      { id: P1, display_name: "Ali", username: "ali", phone: "+60123456789", email: "ali@example.com" },
      { id: P2, display_name: "Badr", username: "badr", phone: "+60199999999", email: "badr@example.com" },
      { id: STRANGER, display_name: "Chen", username: "chen", phone: "+60111111111" },
    ],
    user_roles: [
      { user_id: ADMIN, role: "admin" },
      { user_id: STAFF, role: "store_manager" },
    ],
    products: [
      {
        id: LIVE_PRODUCT,
        title: "ILWIR Pro Jersey",
        slug: "ilwir-pro-jersey",
        description: "A long enough description of the modest full-length pro jersey.",
        price_cents: 12900,
        compare_at_price_cents: null,
        product_kind: "physical",
        is_active: true,
        status: "published",
        catalog_visible: true,
        metadata: {},
        product_images: [{ url: "https://proj.supabase.co/storage/v1/object/public/store-assets/j.webp", alt: "Jersey" }],
        product_variants: [],
      },
    ],
    product_variants: [{ id: "var-1", product_id: LIVE_PRODUCT }],
    order_items: [{ id: "oi-1", variant_id: "var-1" }],
  };
});

const tool = async (file: string) => (await import(`../lib/mcp/tools/${file}.ts`)).default as any;
const call = async (file: string, input: any, userId: string | null) =>
  (await tool(file)).handler(input, ctxFor(userId));
const code = (res: any) => res?.structuredContent?.error?.code ?? null;
const mutating = () => db.writes.filter((w) => w.table !== "store_audit_log");

const HOST_TOOLS: Array<[string, any]> = [
  ["host-get-roster", { session_id: FUTURE }],
  ["host-edit-session", { session_id: FUTURE, patch: { title: "Friday Futsal Night" }, dry_run: true }],
  ["host-cancel-session", { session_id: FUTURE, reason: "weather", dry_run: true }],
  ["host-set-join-lock", { session_id: FUTURE, locked: true, dry_run: true }],
  ["host-message-players", { session_id: FUTURE, message: "Bring a dark shirt", dry_run: true }],
  ["host-get-checkin-code", { session_id: FUTURE }],
  ["host-get-share-links", { session_id: FUTURE }],
];

describe("016 registration", () => {
  const NAMES: Record<string, string> = {
    "host-list-my-sessions": "host_list_my_sessions",
    "host-get-roster": "host_get_roster",
    "host-edit-session": "host_edit_session",
    "host-cancel-session": "host_cancel_session",
    "host-set-join-lock": "host_set_join_lock",
    "host-message-players": "host_message_players",
    "host-get-checkin-code": "host_get_checkin_code",
    "host-get-share-links": "host_get_share_links",
    "store-update-live-product": "store_update_live_product",
    "store-create-product-from-json": "store_create_product_from_json",
    "store-set-product-active": "store_set_product_active",
  };

  it("index.ts imports and registers all 11 tools", async () => {
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    const arr = src.match(/tools:\s*wrapTools\(\[([\s\S]*?)\]\)/)?.[1] ?? "";
    for (const [file, name] of Object.entries(NAMES)) {
      const imp = src.match(new RegExp(`import\\s+(\\w+)\\s+from\\s+"\\./tools/${file}"`));
      expect(imp, `${file} imported`).not.toBeNull();
      expect(arr.split(",").map((s) => s.trim())).toContain(imp![1]);
      expect((await tool(file)).name).toBe(name);
    }
  });

  it("no tool here can mark attendance verified", () => {
    for (const file of [...Object.keys(NAMES).map((f) => `src/lib/mcp/tools/${f}.ts`), "src/lib/session-host-ops.server.ts"]) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/resolve_attendance_review|consume_attendance_challenge|checkin_with_rotating_code|"attended"\s*}/);
    }
  });
});

describe("016 host guards", () => {
  it("host_list_my_sessions: unauthenticated refused, host sees only own sessions", async () => {
    expect(code(await call("host-list-my-sessions", { recent_days: 14, limit: 30 }, null))).toBe("unauthenticated");
    const res = await call("host-list-my-sessions", { recent_days: 14, limit: 30 }, HOST);
    expect(res.isError).toBeUndefined();
    const all = [...res.structuredContent.hosted_sessions.upcoming, ...res.structuredContent.hosted_sessions.recent];
    expect(all.map((s: any) => s.id)).not.toContain(OTHER_HOST);
    expect(all.find((s: any) => s.id === FUTURE).joined_count).toBe(2);
  });

  for (const [file, input] of HOST_TOOLS) {
    it(`${file}: unauthenticated → error, stranger → forbidden, host → ok, admin → ok`, async () => {
      expect(code(await call(file, input, null))).toBe("unauthenticated");
      expect(code(await call(file, input, STRANGER))).toBe("forbidden");
      const hostRes = await call(file, input, HOST);
      expect(hostRes.isError, JSON.stringify(hostRes)).toBeUndefined();
      const adminRes = await call(file, input, ADMIN);
      expect(adminRes.isError, JSON.stringify(adminRes)).toBeUndefined();
    });
  }

  it("a host cannot message players in another host's session", async () => {
    const result = await call(
      "host-message-players",
      { session_id: OTHER_HOST, message: "This is not your session", dry_run: false },
      HOST,
    );
    expect(code(result)).toBe("forbidden");
    expect(mutating()).toEqual([]);
    expect(enqueueMany).not.toHaveBeenCalled();
  });

  it("dry_run host writes perform no write", async () => {
    for (const [file, input] of HOST_TOOLS.filter(([, i]) => i.dry_run)) {
      db.writes = [];
      const res = await call(file, input, HOST);
      expect(res.structuredContent).toBeDefined();
      expect(db.writes, file).toEqual([]);
    }
    expect(enqueueMany).not.toHaveBeenCalled();
  });
});

describe("016 host_edit_session rules", () => {
  it("refuses capacity below the joined count", async () => {
    // Three joined players; capacity 2 passes the schema floor but not the roster.
    db.tables.session_participants.push({ session_id: FUTURE, user_id: STRANGER, status: "attended", joined_at: "4" });
    const res = await call("host-edit-session", { session_id: FUTURE, patch: { capacity: 2 }, dry_run: false }, HOST);
    expect(code(res)).toBe("capacity_below_roster");
    expect(mutating()).toEqual([]);
  });

  it("refuses time/capacity/fee edits on a started session but allows the title", async () => {
    for (const patch of [{ start_at: inDays(5) }, { capacity: 12 }, { fee_cents: 0 }, { end_at: inDays(1) }]) {
      expect(code(await call("host-edit-session", { session_id: STARTED, patch, dry_run: false }, HOST))).toBe("session_started");
    }
    const ok = await call("host-edit-session", { session_id: STARTED, patch: { title: "Renamed game" }, dry_run: true }, HOST);
    expect(ok.isError).toBeUndefined();
  });

  it("refuses any edit on a cancelled session", async () => {
    expect(code(await call("host-edit-session", { session_id: CANCELLED, patch: { title: "New title" }, dry_run: false }, HOST))).toBe("session_cancelled");
  });

  it("refuses a paid fee without a payment QR", async () => {
    expect(code(await call("host-edit-session", { session_id: FUTURE, patch: { fee_cents: 1200 }, dry_run: false }, HOST))).toBe("payment_rule");
  });

  it("a real edit writes sessions + one change-log row per field + notifies players", async () => {
    const res = await call("host-edit-session", { session_id: FUTURE, patch: { capacity: 12, title: "Bigger game" }, dry_run: false }, HOST);
    expect(res.isError).toBeUndefined();
    const log = db.writes.find((w) => w.table === "session_change_log");
    expect(log!.payload.map((r: any) => r.field).sort()).toEqual(["capacity", "title"]);
    expect(log!.payload[0]).toMatchObject({ session_id: FUTURE, actor_id: HOST });
    expect(enqueueMany).toHaveBeenCalledTimes(1);
    expect(enqueueMany.mock.calls[0][0]).not.toContain(HOST);
    const audit = db.writes.find((w) => w.table === "store_audit_log");
    expect(audit!.payload).toMatchObject({ actor: HOST, action: "mcp.host_edit_session", entity: "sessions", entity_id: FUTURE });
  });
});

describe("016 host roster / cancel / message / share", () => {
  it("roster never includes phone or email", async () => {
    const res = await call("host-get-roster", { session_id: FUTURE }, HOST);
    expect(res.isError, JSON.stringify(res)).toBeUndefined();
    const text = JSON.stringify(res);
    expect(text).not.toMatch(/\+601|@example\.com|phone|email/);
    // Spec 017 adds is_host; still no phone/email keys.
    expect(res.structuredContent.roster.players[0]).toEqual({ display_name: "Ali", handle: "ali", status: "joined", is_host: false });
    expect(res.structuredContent.roster.joined_count).toBe(2);
  });

  it("cancel requires confirm=true before writing", async () => {
    const preview = await call("host-cancel-session", { session_id: FUTURE, reason: "venue", confirm: false, dry_run: false }, HOST);
    expect(preview.structuredContent.session_cancel.confirmation_required).toBe(true);
    expect(db.writes).toEqual([]);
    const done = await call("host-cancel-session", { session_id: FUTURE, reason: "venue", confirm: true, dry_run: false }, HOST);
    expect(done.isError).toBeUndefined();
    expect(db.tables.sessions.find((s) => s.id === FUTURE)!.status).toBe("cancelled");
    expect(db.writes.find((w) => w.table === "session_change_log")!.payload).toMatchObject({ field: "status", new_value: "cancelled" });
  });

  it("message refuses over 500 chars and locked sessions", async () => {
    expect(code(await call("host-message-players", { session_id: FUTURE, message: "x".repeat(501), dry_run: false }, HOST))).toBe("invalid_message");
    db.tables.sessions.find((s) => s.id === FUTURE)!.joins_locked = true;
    expect(code(await call("host-message-players", { session_id: FUTURE, message: "hi", dry_run: false }, HOST))).toBe("session_locked");
  });

  it("checkin code is fetched through the user-scoped RPC", async () => {
    const res = await call("host-get-checkin-code", { session_id: FUTURE }, HOST);
    expect(res.structuredContent.checkin_code.code).toBe("AB12CD");
    expect(db.rpcCalls.some((c) => c.fn === "get_session_checkin_code")).toBe(true);
  });

  it("share links use the canonical origin and slug", async () => {
    const res = await call("host-get-share-links", { session_id: FUTURE }, HOST);
    expect(res.structuredContent.share_links.join_url).toBe("https://ilwirsports.app/join/friday-futsal");
    expect(res.structuredContent.share_links.session_url).toBe("https://ilwirsports.app/session/friday-futsal");
  });
});

describe("016 store tools", () => {
  const STORE: Array<[string, any]> = [
    ["store-update-live-product", { product_id: LIVE_PRODUCT, patch: { seo_title: "Pro Jersey" }, dry_run: true }],
    ["store-create-product-from-json", { product: { title: "Training Bib", price_cents: 1500, currency: "MYR", kind: "physical", images: [], variants: [] }, dry_run: true }],
    ["store-set-product-active", { product_id: LIVE_PRODUCT, mode: "unpublish", confirm: false }],
  ];

  for (const [file, input] of STORE) {
    it(`${file}: unauthenticated → error, non-staff → forbidden, staff → ok, no write on preview`, async () => {
      expect(code(await call(file, input, null))).toBe("unauthenticated");
      expect(code(await call(file, input, HOST))).toBe("forbidden");
      const res = await call(file, input, STAFF);
      expect(res.isError, JSON.stringify(res)).toBeUndefined();
      expect(db.writes).toEqual([]);
    });
  }

  it("create_from_json writes an inactive draft and never publishes", async () => {
    const res = await call(
      "store-create-product-from-json",
      {
        product: {
          title: "Training Bib",
          price_cents: 1500,
          currency: "MYR",
          kind: "physical",
          images: [
            { url: "https://proj.supabase.co/storage/v1/object/public/store-assets/bib.webp", alt: "Bib" },
            { url: "https://cdn.example.com/bib.jpg", alt: "Bib external" },
          ],
          variants: [{ name: "M", stock: 5 }],
        },
        dry_run: false,
      },
      STAFF,
    );
    expect(res.isError, JSON.stringify(res)).toBeUndefined();
    const insert = db.writes.find((w) => w.table === "products" && w.op === "insert");
    expect(insert!.payload).toMatchObject({ is_active: false, status: "draft", catalog_visible: false, slug: "training-bib" });
    expect(db.rpcCalls.some((c) => /publish/.test(c.fn))).toBe(false);
    const out = res.structuredContent.product_draft;
    expect(out.is_active).toBe(false);
    expect(out.pending_media).toHaveLength(1);
    expect(out.next_step).toContain("store_publish_product_with_confirmation");
  });

  it("update_live_product refuses an edit that breaks catalog truth on a live product", async () => {
    const res = await call("store-update-live-product", { product_id: LIVE_PRODUCT, patch: { description: "too short" }, dry_run: false }, STAFF);
    expect(code(res)).toBe("catalog_truth_failed");
    expect(mutating()).toEqual([]);
  });

  it("update_live_product refuses a kind change on an ordered product", async () => {
    const res = await call("store-update-live-product", { product_id: LIVE_PRODUCT, patch: { product_kind: "digital_download" }, dry_run: false }, STAFF);
    expect(code(res)).toBe("kind_locked");
  });

  it("update_live_product applies a valid edit, keeps visibility, returns the public URL", async () => {
    // m10: a live price change needs a reason and the confirm_token from its preview.
    const liveEdit = { product_id: LIVE_PRODUCT, patch: { price_cents: 13900, seo_title: "Pro Jersey" }, dry_run: false };
    const preview = await call("store-update-live-product", { ...liveEdit, reason: "Owner approved the Pro Jersey price" }, STAFF);
    const res = await call(
      "store-update-live-product",
      { ...liveEdit, reason: "Owner approved the Pro Jersey price", confirm_token: preview.structuredContent.live_product_edit.confirm_token },
      STAFF,
    );
    expect(res.isError, JSON.stringify(res)).toBeUndefined();
    expect(res.structuredContent.live_product_edit.public_url).toBe("https://ilwirsports.app/product/ilwir-pro-jersey");
    const upd = db.writes.find((w) => w.table === "products" && w.op === "update");
    expect(upd!.payload).not.toHaveProperty("is_active");
    expect(upd!.payload.metadata).toMatchObject({ seo_title: "Pro Jersey" });
  });

  it("set_product_active unpublishes only with confirm=true and the preview's diff_hash", async () => {
    // 021 converge T067: confirm needs the hash the preview returned for this product state.
    const preview = await call("store-set-product-active", { product_id: LIVE_PRODUCT, mode: "unpublish", confirm: false }, STAFF);
    const diffHash = preview.structuredContent?.product_visibility?.diff_hash;
    expect(typeof diffHash, JSON.stringify(preview)).toBe("string");
    // Counts the change's own row only. Unpublish effects (store.article_drafted, …) are separate actions with their own rows.
    const auditFor = () => (db.tables.store_audit_log ?? []).filter((r: Row) => r.entity_id === LIVE_PRODUCT && r.action === "mcp.store_set_product_active").length;
    const auditBefore = auditFor();
    const res = await call("store-set-product-active", { product_id: LIVE_PRODUCT, mode: "unpublish", confirm: true, diff_hash: diffHash }, STAFF);
    expect(res.isError, JSON.stringify(res)).toBeUndefined();
    expect(db.tables.products[0]).toMatchObject({ is_active: false, status: "draft", catalog_visible: false });
    // Disposition (T067): the tool writes no audit row itself; the confirm RPC writes exactly one for this change.
    expect(auditFor() - auditBefore).toBe(1);
  });
});
