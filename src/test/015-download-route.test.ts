/**
 * Spec 015 T022 (FR-C03 / FR-C04) — the authorised download route and
 * `listMyLibrary`.
 *
 * Hermetic: the supabase admin client and the storage signer are in-memory
 * fakes, so the whole authorization matrix is proven without docker/network.
 *
 * The authorization matrix under test (identity → ownership → status → limit
 * → asset):
 *   - signed-in owner            → 200 private attachment + allowed=true event
 *   - a different signed-in user → 404 (never 403: no id enumeration) + allowed=false
 *   - guest with the order token → 200 private attachment
 *   - no identity at all         → 401
 *   - revoked                    → 410
 *   - downloads_used >= limit    → 429
 *   - missing object             → 404 + ONE deduped admin alert for N attempts
 *   - a client-supplied user id is ignored; identity is the bearer token only
 *   - listMyLibrary returns only the caller's active entitlements, newest first
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const requestFixture = vi.hoisted(() => ({url:"https://ilwirsports.app/_server/fixture"}));
vi.mock("@tanstack/react-start/server", () => ({getRequest:()=>({url:requestFixture.url})}));
afterEach(()=>vi.unstubAllEnvs());

const state = vi.hoisted(() => ({
  entitlements: new Map<string, Record<string, unknown>>(),
  orders: new Map<string, Record<string, unknown>>(),
  products: new Map<string, Record<string, unknown>>(),
  assets: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
  entitlementUpdates: [] as Array<Record<string, unknown>>,
  queryLog: [] as Array<Record<string, unknown>>,
  tokens: {} as Record<string, string>,
  signResult: null as { data: unknown; error: unknown } | null,
  revokeDuringSign: false,
  signedPath: null as string | null,
  signedTtl: null as number | null,
  signedOptions: null as unknown,
  alerts: [] as Array<Record<string, unknown>>,
  alertSeen: new Set<string>(),
  alertsDelivered: 0,
  tickets: [] as Array<Record<string, unknown>>,
  storageDownloads: [] as string[],
  storageBody: "sample-pdf-body",
}));

const SIGNED_URL = "https://proj.supabase.co/storage/v1/object/sign/store-digital/digital/p1/v2.pdf?token=xyz";

vi.mock("@/integrations/supabase/client.server", () => {
  function matches(row: Record<string, any>, filters: Array<[string, unknown]>): boolean {
    return filters.every(([col, value]) =>
      Array.isArray(value) ? value.includes(row[col]) : row[col] === value,
    );
  }
  function tableRows(table: string): Array<Record<string, any>> {
    if (table === "product_entitlements") return [...state.entitlements.values()] as any;
    if (table === "orders") return [...state.orders.values()] as any;
    if (table === "products") return [...state.products.values()] as any;
    if (table === "product_digital_assets") return state.assets as any;
    return [];
  }
  function logQuery(b: any) {
    if (b._op === "select") {
      state.queryLog.push({ table: b._table, op: "select", filters: [...b._filters], order: b._order });
    }
  }
  function resolveOne(b: any) {
    logQuery(b);
    const row = tableRows(b._table).find((r) => matches(r, b._filters)) ?? null;
    return { data: row, error: null };
  }
  function resolveMany(b: any) {
    logQuery(b);
    if (b._op === "insert") {
      if (b._table === "product_download_events") state.events.push({ ...b._insert });
      if (b._table === "store_download_tickets") state.tickets.push({ ...b._insert });
      return { data: null, error: null };
    }
    if (b._op === "update") {
      state.entitlementUpdates.push({ table: b._table, patch: b._patch, filters: b._filters });
      // Mirror the guarded consume: only rows still matching every filter
      // (id + downloads_used) are patched and returned, so a lost race
      // yields zero rows exactly like PostgREST.
      const rows = tableRows(b._table).filter((r) => matches(r, b._filters));
      for (const r of rows) Object.assign(r, b._patch);
      return { data: rows.map((r) => ({ id: r.id })), error: null };
    }
    let rows = tableRows(b._table).filter((r) => matches(r, b._filters));
    if (b._order) {
      const { column, ascending } = b._order;
      rows = [...rows].sort((x, y) => {
        const a = String(x[column] ?? "");
        const z = String(y[column] ?? "");
        return ascending === false ? (a < z ? 1 : a > z ? -1 : 0) : a < z ? -1 : a > z ? 1 : 0;
      });
    }
    return { data: rows, error: null };
  }
  function builder(table: string) {
    const b: any = { _table: table, _op: null, _filters: [], _patch: null, _insert: null, _order: null };
    b.select = () => {
      if (b._op === null) b._op = "select";
      return b;
    };
    b.eq = (c: string, v: unknown) => {
      b._filters.push([c, v]);
      return b;
    };
    b.in = (c: string, v: unknown[]) => {
      b._filters.push([c, v]);
      return b;
    };
    b.is = (c: string, v: unknown) => {
      b._filters.push([c, v]);
      return b;
    };
    b.order = (column: string, opts?: { ascending?: boolean }) => {
      b._order = { column, ascending: opts?.ascending };
      return b;
    };
    b.update = (patch: Record<string, unknown>) => {
      b._op = "update";
      b._patch = patch;
      return b;
    };
    b.insert = (row: Record<string, unknown>) => {
      b._op = "insert";
      b._insert = row;
      return b;
    };
    b.maybeSingle = async () => resolveOne(b);
    b.single = async () => resolveOne(b);
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
      Promise.resolve(resolveMany(b)).then(res, rej);
    return b;
  }
  return {
    supabaseAdmin: {
      from: (table: string) => builder(table),
      rpc: async (name: string, args: any) => {
        if (name !== "issue_store_download_ticket_v2") {
          return { data: null, error: { message: "unknown RPC" } };
        }
        const ent = state.entitlements.get(args.p_entitlement) as any;
        if (!ent || ent.user_id !== args.p_user) {
          return { data: { allowed: false, reason: "not_found" }, error: null };
        }
        if (ent.status !== "active") {
          state.events.push({ entitlement_id: ent.id, user_id: args.p_user, allowed: false, reason: "revoked" });
          return { data: { allowed: false, reason: "revoked" }, error: null };
        }
        const product = state.products.get(ent.product_id) as any;
        if (!product || ent.downloads_used >= product.download_limit) {
          return { data: { allowed: false, reason: "limit_reached" }, error: null };
        }
        const asset = state.assets.find((a) => a.product_id === ent.product_id && a.is_current) as any;
        if (!asset || !asset.bytes) {
          return { data: { allowed: false, reason: "asset_missing" }, error: null };
        }
        state.tickets.push({ id: args.p_ticket, entitlement_id: ent.id, storage_path: asset.storage_path });
        // R122: issuer does not consume a download before the byte response.
        return { data: { allowed: true, expires_in: 60 }, error: null };
      },
      storage: {
        from: () => ({
          download: async (path: string) => {
            state.storageDownloads.push(path);
            return { data: new Blob([state.storageBody], { type: "application/pdf" }), error: null };
          },
          createSignedUrl: async (path: string, ttl: number, options?: unknown) => {
            state.signedPath = path;
            if (state.revokeDuringSign) {
              const row = state.entitlements.values().next().value;
              if (row) row.status = "revoked";
            }
            state.signedTtl = ttl;
            state.signedOptions = options;
            return state.signResult ?? { data: { signedUrl: SIGNED_URL }, error: null };
          },
        }),
      },
      auth: {
        getUser: async (token: string) => {
          const id = state.tokens[token];
          return { data: { user: id ? { id } : null }, error: null };
        },
      },
    },
  };
});

// Simulate the existing alert path's DB-backed dedupe: a repeated dedupeKey
// does not deliver a second notification (unique (user_id, dedupe_key)).
vi.mock("@/lib/notify-admins.server", () => ({
  notifyAdmins: async (args: Record<string, unknown>) => {
    state.alerts.push(args);
    const key = String(args.dedupeKey ?? "");
    if (state.alertSeen.has(key)) return { admins: 1, delivered: false, emailed: 0 };
    state.alertSeen.add(key);
    state.alertsDelivered += 1;
    return { admins: 1, delivered: true, emailed: 0 };
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: (v: unknown) => {
        builder.validator = v;
        return builder;
      },
      handler: (h: unknown) => {
        const fn: any = async (options?: { data?: unknown }) =>
          (h as Function)({ data: options?.data ?? {}, context: {} });
        fn.__handler = h;
        return fn;
      },
    };
    return builder;
  },
  createFileRoute: () => (options: unknown) => ({ options }),
}));

const ENT = "11111111-1111-4111-8111-111111111111";
const OTHER_ENT = "22222222-2222-4222-8222-222222222222";

function seedProduct(over: Record<string, unknown> = {}) {
  state.products.set("prod-1", {
    id: "prod-1",
    title: "Obsidian Energy Field Guide",
    slug: "obsidian-energy",
    product_kind: "digital_download",
    download_limit: 5,
    ...over,
  });
}

function seedAsset(over: Record<string, unknown> = {}) {
  state.assets.push({
    product_id: "prod-1",
    storage_path: "digital/prod-1/v2.pdf",
    filename: "field-guide.pdf",
    mime: "application/pdf",
    bytes: 15,
    version: 2,
    is_current: true,
    ...over,
  });
}

function seedEntitlement(over: Record<string, unknown> = {}) {
  const id = String(over.id ?? ENT);
  state.entitlements.set(id, {
    id,
    product_id: "prod-1",
    order_id: null,
    user_id: "user-a",
    status: "active",
    downloads_used: 0,
    created_at: "2026-10-01T00:00:00Z",
    ...over,
  });
}

async function invokeDownload(opts: {
  entitlementId?: string;
  bearer?: string;
  query?: Record<string, string>;
}) {
  const entitlementId = opts.entitlementId ?? ENT;
  const { Route } = await import("@/routes/api.store.download.$entitlementId");
  const handler = (Route.options as any).server.handlers.GET;
  const url = new URL(`http://localhost/api/store/download/${entitlementId}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const headers: Record<string, string> = {};
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  return handler({
    request: new Request(url.toString(), { method: "GET", headers }),
    params: { entitlementId },
  });
}

beforeEach(() => {
  state.entitlements.clear();
  state.orders.clear();
  state.products.clear();
  state.assets = [];
  state.events = [];
  state.entitlementUpdates = [];
  state.queryLog = [];
  state.tokens = { "t-a": "user-a", "t-b": "user-b" };
  state.signResult = null;
  state.revokeDuringSign = false;
  state.storageBody = "sample-pdf-body";
  state.signedPath = null;
  state.signedTtl = null;
  state.signedOptions = null;
  state.alerts = [];
  state.alertSeen = new Set();
  state.alertsDelivered = 0;
  state.tickets = [];
  state.storageDownloads = [];
});

describe("GET /api/store/download/$entitlementId", () => {
  it("owner receives private bytes and attachment headers, never a redirect to storage", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();

    const res = await invokeDownload({ bearer: "t-a" });

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.text()).toBe("sample-pdf-body");
    expect(state.storageDownloads).toEqual(["digital/prod-1/v2.pdf"]);
    expect(state.signedPath).toBe("digital/prod-1/v2.pdf");
    expect(state.signedTtl).toBe(60);
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({ entitlement_id: ENT, user_id: "user-a", allowed: true, reason: "ok" });
    expect(state.entitlementUpdates.at(-1)).toMatchObject({
      table: "product_entitlements",
      patch: { downloads_used: 1 },
    });
  });

  it("signs the URL with a 60 s TTL", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();
    await invokeDownload({ bearer: "t-a" });
    expect(state.signedTtl).toBe(60);
  });

  it("signs the URL as an attachment, so the file is saved and never rendered inline (022 C2-03)", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();
    await invokeDownload({ bearer: "t-a" });
    expect(state.signedOptions).toEqual({ download: true });
  });

  it("a different signed-in user gets 404 (never 403) with allowed=false", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();

    const res = await invokeDownload({ bearer: "t-b" });

    expect([403, 404]).toContain(res.status);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: "not_owner" });
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({ allowed: false, reason: "not_owner" });
    expect(state.signedPath).toBeNull();
  });

  it("revoked entitlement → 410 and an audited refusal", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement({ status: "revoked" });

    const res = await invokeDownload({ bearer: "t-a" });

    expect(res.status).toBe(410);
    expect(state.events[0]).toMatchObject({ allowed: false, reason: "revoked" });
  });

  it("a refund/revoke racing with object signing returns 410 without disclosing the signed link", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();
    state.revokeDuringSign = true;
    const res = await invokeDownload({ bearer: "t-a" });
    expect(res.status).toBe(410);
    expect(res.headers.get("location")).toBeNull();
    expect(state.entitlements.get(ENT)?.status).toBe("revoked");
    expect(state.entitlements.get(ENT)?.downloads_used).toBe(0);
    expect(state.events.at(-1)).toMatchObject({ allowed: false, reason: "revoked" });
  });

  it("downloads_used at the product limit → 429 and an audited refusal", async () => {
    seedProduct({ download_limit: 5 });
    seedAsset();
    seedEntitlement({ downloads_used: 5 });

    const res = await invokeDownload({ bearer: "t-a" });

    expect(res.status).toBe(429);
    expect(state.events[0]).toMatchObject({ allowed: false, reason: "limit_reached" });
    expect(state.signedPath).toBeNull();
  });

  it("a concurrent pair mints exactly one URL — the loser gets 429, not a URL", async () => {
    // T090 review: the guarded consume is the arbiter. Both readers see
    // used=0 under a limit of 1; the winner's update matches, the loser's
    // matches zero rows and must refuse (the old code ignored the update
    // result and handed both callers a valid signed URL).
    seedProduct({ download_limit: 1 });
    seedAsset();
    seedEntitlement({ downloads_used: 0 });
    const { authorizeDownload } = await import("@/lib/store/digital-delivery.server");

    const [a, b] = await Promise.all([
      authorizeDownload({ entitlementId: ENT, userId: "user-a" }),
      authorizeDownload({ entitlementId: ENT, userId: "user-a" }),
    ]);

    const allowed = [a, b].filter((d) => d.allowed);
    const refused = [a, b].filter((d) => !d.allowed);
    expect(allowed).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ status: 429, reason: "limit_reached" });
    expect(state.entitlements.get(ENT)?.downloads_used).toBe(1);
    expect(state.entitlementUpdates).toHaveLength(2);
    expect(state.events.filter((e) => e.allowed && e.reason === "ok")).toHaveLength(1);
    expect(state.events.filter((e) => !e.allowed && e.reason === "limit_reached")).toHaveLength(1);
  });

  it("rejects unknown or oversized private assets before consuming a download", async () => {
    for (const invalidBytes of [0, null, 64 * 1024 * 1024 + 1]) {
      state.entitlements.clear();
      state.assets = [];
      state.entitlementUpdates = [];
      state.storageDownloads = [];
      state.signedPath = null;
      seedProduct();
      seedAsset({ bytes: invalidBytes });
      seedEntitlement();
      const res = await invokeDownload({ bearer: "t-a" });
      expect(res.status).toBe(404);
      expect(state.entitlementUpdates).toHaveLength(0);
      expect(state.storageDownloads).toHaveLength(0);
      expect(state.signedPath).toBeNull();
      expect(state.entitlements.get(ENT)?.downloads_used).toBe(0);
    }
  });

  it("a missing object → 404 and exactly ONE admin alert across two attempts", async () => {
    seedProduct();
    seedAsset(); // row exists …
    seedEntitlement();
    state.signResult = { data: null, error: { message: "Object not found" } }; // … object gone

    const first = await invokeDownload({ bearer: "t-a" });
    const second = await invokeDownload({ bearer: "t-a" });

    expect(first.status).toBe(404);
    expect(second.status).toBe(404);
    expect(state.events).toHaveLength(2);
    expect(state.events.every((e) => e.allowed === false && e.reason === "asset_missing")).toBe(true);
    expect(state.alerts).toHaveLength(2);
    expect(state.alerts[0].dedupeKey).toBe(state.alerts[1].dedupeKey);
    expect(state.alertsDelivered).toBe(1);
  });

  it("ignores a client-supplied user id (identity is the bearer token only)", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement(); // owned by user-a

    // A spoofed ?user_id=user-a must NOT make user-b the owner.
    const spoofed = await invokeDownload({ bearer: "t-b", query: { user_id: "user-a" } });
    expect(spoofed.status).toBe(404);

    // With no bearer at all, ?user_id=user-a is not an identity → 401.
    const anonymous = await invokeDownload({ query: { user_id: "user-a" } });
    expect(anonymous.status).toBe(401);

    // The real owner still succeeds even if a bogus user id is present.
    const owner = await invokeDownload({ bearer: "t-a", query: { user_id: "user-b" } });
    expect(owner.status).toBe(200);
  });

  it("guest order token streams a private attachment; a wrong token does not", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement({ user_id: null, order_id: "order-1" });
    state.orders.set("order-1", {
      id: "order-1",
      user_id: null,
      guest_token: "tok-xyz",
      guest_expires_at: "2099-01-01T00:00:00Z",
    });

    const ok = await invokeDownload({ query: { token: "tok-xyz" } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("location")).toBeNull();
    expect(await ok.text()).toBe("sample-pdf-body");

    const bad = await invokeDownload({ query: { token: "wrong-token" } });
    expect(bad.status).toBe(404);
  });

  it("no identity at all → 401", async () => {
    seedProduct();
    seedAsset();
    seedEntitlement();
    const res = await invokeDownload({});
    expect(res.status).toBe(401);
    expect(state.events).toHaveLength(0);
  });
});

describe("R201 signed-in library download ticket issuance", () => {
  it("returns only a one-use app-domain ticket, never the raw Supabase signed URL", async () => {
    vi.stubEnv("PUBLIC_APP_ORIGIN","https://ilwirsports.app");
    requestFixture.url="https://ilwirsports.app/_server/fixture";
    seedProduct();
    seedAsset();
    seedEntitlement();
    const { getLibraryDownloadUrl } = await import("@/lib/store/library.functions");
    const result = await (getLibraryDownloadUrl as any).__handler({
      data: { entitlementId: ENT },
      context: { userId: "user-a", supabase: {} },
    });
    expect(result.ok).toBe(true);
    expect(result.url).toMatch(/^https:\/\/ilwirsports\.app\/api\/store\/ticket\/[a-f0-9-]{36}$/);
    expect(result.url).not.toContain("supabase.co");
    expect(result.url).not.toContain("storage/v1/object/sign");
    expect(result.expiresIn).toBe(60);
    expect(state.tickets).toHaveLength(1);
    expect(state.tickets[0]).toMatchObject({
      entitlement_id: ENT,
      storage_path: "digital/prod-1/v2.pdf",
    });
    expect(state.entitlements.get(ENT)?.downloads_used).toBe(0);
  });
});

describe("listMyLibrary", () => {
  it("returns only the caller's active entitlements, newest first", async () => {
    seedProduct({ download_limit: 5 });
    seedAsset({ version: 2 });
    seedEntitlement({ id: ENT, user_id: "user-a", downloads_used: 2, created_at: "2026-10-01T00:00:00Z" });
    seedEntitlement({ id: OTHER_ENT, user_id: "user-b", downloads_used: 0 });
    seedEntitlement({
      id: "33333333-3333-4333-8333-333333333333",
      user_id: "user-a",
      status: "revoked",
    });
    seedEntitlement({
      id: "44444444-4444-4444-8444-444444444444",
      user_id: "user-a",
      downloads_used: 0,
      created_at: "2026-10-02T00:00:00Z",
    });

    const { listMyLibrary } = await import("@/lib/store/library.functions");
    const result = await (listMyLibrary as any).__handler({
      data: {},
      context: { userId: "user-a", supabase: {} },
      method: "GET",
      serverFnMeta: {},
    });

    expect(result.viewerId).toBe("user-a");
    expect(result.items).toHaveLength(2);
    expect(result.items.map((i: any) => i.entitlementId)).toEqual([
      "44444444-4444-4444-8444-444444444444",
      ENT,
    ]);
    expect(result.items[0]).toMatchObject({
      version: 2,
      downloadsLeft: 5,
      product: { id: "prod-1", title: "Obsidian Energy Field Guide" },
    });
    expect(result.items[1]).toMatchObject({ version: 2, downloadsLeft: 3 });

    // The scope is enforced by an explicit user_id filter on the read.
    const entQuery = state.queryLog.find(
      (q) => q.table === "product_entitlements" && (q.filters as any[]).some((f) => f[0] === "user_id"),
    );
    expect(entQuery).toBeTruthy();
    expect((entQuery!.filters as any[]).find((f) => f[0] === "user_id")).toEqual(["user_id", "user-a"]);
  });

  it("returns an empty list when the caller has no active entitlement", async () => {
    const { listMyLibrary } = await import("@/lib/store/library.functions");
    const result = await (listMyLibrary as any).__handler({
      data: {},
      context: { userId: "user-nobody", supabase: {} },
      method: "GET",
      serverFnMeta: {},
    });
    expect(result).toEqual({ viewerId: "user-nobody", items: [] });
  });
});

describe("R123 reader route is separate from quota-consuming download",()=>{
  it("only authenticated owner may read; actual PDF response leaves allowance and audit unchanged",async()=>{
    seedProduct();
    state.storageBody="%PDF-1.7\n%fixture";
    seedAsset({id:"asset-1",bytes:state.storageBody.length});
    seedEntitlement({downloads_used:5});
    const good=await invokeDownload({bearer:"t-a",query:{intent:"read"}});
    expect(good.status).toBe(200);
    expect(await good.text()).toBe(state.storageBody);
    expect(state.entitlements.get(ENT)?.downloads_used).toBe(5);
    expect(state.events).toHaveLength(0);
    expect(state.entitlementUpdates).toHaveLength(0);
    expect((await invokeDownload({bearer:"t-b",query:{intent:"read"}})).status).toBe(404);
    expect((await invokeDownload({query:{intent:"read",token:"guest-proof"}})).status).toBe(401);
  });
});
