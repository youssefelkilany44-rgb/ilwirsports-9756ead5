import { beforeEach, describe, expect, it, vi } from "vitest";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import { selectMerchantOrderPage, selectPersistedMerchantOrderPage, normalizeMerchantOrderEntitlements, type MerchantOrderCandidate } from "@/lib/store/merchant-order-page";
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import { filterOrders } from "@/lib/order-search";
import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";
import { parseSavedMerchantOrderViews } from "@/lib/store/merchant-order-views";
import { orderIsFree } from "@/lib/store/order-free";
import { listMerchantOrdersFiltered } from "@/lib/store/merchant-orders-query.functions";

/**
 * Release-specific Spec037 A16 contract: existing staff query, actual Zod
 * validator, role check, complete scan, selector, detail hydration and saved
 * views. TanStack transport/auth identity and PostgREST are synthetic.
 * R47 adds only the free-claim and source-review facets; the original R5 assertion and legacy aggregate filters are preserved.
 */
const db = vi.hoisted(() => ({ rows: [] as any[], roles: ["admin"], calls: [] as any[], failCount: false, failScan: false, missingDetail: false, failRole: false, changedClaim: false }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (x: unknown) => x;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => { validate = fn; return chain; },
      handler: (fn: (input: any) => unknown) => async ({ data }: any) => fn({ data: validate(data), context: { userId: "staff-fixture" } }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/refund/reconcile", () => ({ reconcileRefundState: async () => ({ drifts: [] }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const call: any = { table, where: [], orders: [], columns: "", options: {}, range: undefined };
      db.calls.push(call);
      const query: any = {
        select(columns: string, options = {}) { call.columns = columns; call.options = options; return query; },
        eq(k: string, v: unknown) { call.where.push(["eq", k, v]); return query; },
        is(k: string, v: unknown) { call.where.push(["is", k, v]); return query; },
        in(k: string, v: unknown) { call.where.push(["in", k, v]); return query; },
        gte(k: string, v: unknown) { call.where.push(["gte", k, v]); return query; },
        lt(k: string, v: unknown) { call.where.push(["lt", k, v]); return query; },
        order(k: string, options: { ascending: boolean }) { call.orders.push([k, options.ascending]); return query; },
        range(from: number, to: number) { call.range = [from, to]; return query; },
        then(resolve: any, reject: any) {
          return Promise.resolve().then(() => {
            if (table === "user_roles") {
              expect(call.where).toEqual([["eq", "user_id", "staff-fixture"]]);
              return db.failRole ? { data: null, error: { message: "Role outage" } } : { data: db.roles.map(role => ({ role })), error: null };
            }
            if (table === "product_variants") {
              expect(call.columns).toBe("id, products:product_id(product_kind)");
              const ids = call.where.find((x: any) => x[0] === "in")[2] as string[];
              return { data: ids.filter(id => ["physical", "digital_download"].includes(id)).map(id => ({ id, products: { product_kind: id } })), error: null };
            }
            if (table === "profiles") return { data: [], error: null };
            if (table !== "orders") throw new Error("Unexpected table " + table);
            const projection = call.columns.startsWith("id, created_at");
            const details = call.columns.startsWith("*,");
            if (projection && db.failScan) return { data: null, error: { message: "Scan outage" } };
            const matched = db.rows.filter(row => call.where.every(([op,k,v]: any[]) => {
              if (op === "eq" || op === "is") return row[k] === v;
              if (op === "in") return v.includes(row[k]);
              if (op === "gte") return Date.parse(row[k]) >= Date.parse(v);
              if (op === "lt") return Date.parse(row[k]) < Date.parse(v);
              throw new Error("Unknown query predicate " + op);
            }));
            const ordered = [...matched].sort((a,b) => {
              for (const [k, asc] of call.orders) {
                const cmp = k === "created_at" ? Date.parse(a[k]) - Date.parse(b[k]) : a[k].localeCompare(b[k]);
                if (cmp) return asc ? cmp : -cmp;
              }
              return 0;
            });
            let data = call.range ? ordered.slice(call.range[0],call.range[1]+1) : ordered;
            if (details && call.where.some((x: any) => x[0] === "in")) {
              data = [...data].reverse(); // PostgREST IN does not preserve input order.
              if (db.missingDetail) data = data.slice(1);
            }
            if (projection || details) {
              expect(call.columns).toContain("free_claims!free_claims_order_id_fkey(id,order_id,variant_id)");
              expect(call.columns).not.toContain("email_hash");
            }
            if (projection) data = data.map(({id,created_at,status,payment_mode,total_cents,shipping_name,guest_email,shipping_phone,shipping_city,commerce_quote,order_items,order_entitlements,free_claims}) => ({
              id,created_at,status,payment_mode,total_cents,shipping_name,guest_email,shipping_phone,shipping_city,commerce_quote,
              order_items: order_items.map(({id,order_id,variant_id,quantity,unit_price_cents}: any) => ({id,order_id,variant_id,quantity,unit_price_cents})),
              order_entitlements: order_entitlements.map(({id,kind}: any) => ({id,kind})),
              free_claims: free_claims.map(({id,order_id,variant_id}: any) => ({id,order_id,variant_id})),
            }));
            else if (details) data = data.map(({free_claims, ...row}) => ({...row, free_claims: db.changedClaim ? [] : free_claims.map(({id,order_id,variant_id}:any)=>({id,order_id,variant_id}))}));
            const count = (call.options as any).count === "exact" && !db.failCount ? matched.length : null;
            return { data: (call.options as any).head ? null : structuredClone(data), count, error: null };
          }).then(resolve,reject);
        },
      };
      return query;
    },
  },
}));

const ts = "2026-11-24T16:00:00.000Z"; // Malaysia Nov 25 midnight.
const product = (id: string, kind = "physical", overrides: Partial<Omit<MerchantOrderCandidate, "order_items" | "order_entitlements" | "free_claims">> & { order_items?: NonNullable<MerchantOrderCandidate["order_items"]>; order_entitlements?: Array<{id:string;kind?:string|null}>; free_claims?: NonNullable<MerchantOrderCandidate["free_claims"]> } = {}) => ({
  id, created_at: ts, status: "paid", payment_mode: "live", total_cents: 1000, currency: "MYR",
  user_id: null, shipping_name: "Fixture customer", guest_email: null, shipping_phone: null, shipping_city: null,
  order_items: [{ id: id + "-line", order_id:id, variant_id: kind, quantity:1, unit_price_cents:overrides.total_cents ?? 1000 }],
  commerce_quote: { lines: [{ variant_id: kind, product_kind: kind }] },
  order_entitlements: [], free_claims: [], ...overrides,
});
const fixture = () => [
  product("a-paid"),
  product("b-verified-free", "digital_download", {payment_mode:"free", total_cents:0, free_claims:[{id:"claim-1",order_id:"b-verified-free",variant_id:"digital_download"}]}),
  product("c-free-stamp", "digital_download", {payment_mode:"free", total_cents:0}),
  product("d-sandbox", "physical", {payment_mode:"sandbox",status:"pending_review"}),
  product("e-unknown", "physical", {payment_mode:null,status:"refund_requested"}),
  product("f-comp", "physical", {order_items:[],order_entitlements:[{id:"comp",kind:"flex_entry"}]}),
  product("g-mixed", "physical", {order_entitlements:[{id:"mixed-ent",kind:"league_entry"}]}),
  product("h-unclassified", "physical", {order_items:[],order_entitlements:[],commerce_quote:null}),
  product("i-digital", "digital_download"),
  product("j-zero-live", "digital_download", {total_cents:0}),
  product("k-unverified", "missing-variant", {commerce_quote:null}),
];
const list = (data: Record<string, unknown> = {}) => listMerchantOrdersFiltered({data: data as any});
const ids = (r: Awaited<ReturnType<typeof list>>) => r.rows.map(row => row.id);
const sort = (x: string[]) => [...x].sort();
const counts = (status: Partial<Record<(typeof ORDER_STATUSES)[number], number>>) =>
  Object.fromEntries([["all",Object.values(status).reduce((a,b)=>a+b,0)],...ORDER_STATUSES.map(key=>[key,status[key]??0])]);
beforeEach(() => {
  db.rows = fixture(); db.roles = ["admin"]; db.calls = [];
  db.failCount = db.failScan = db.missingDetail = db.failRole = db.changedClaim = false;
});

describe("Narrow release merchant order entry points", () => {

  it("matches the R46 legacy filter oracle across the full legacy category/mode/action/status matrix and representative search/page combinations", () => {
    const rows = [...fixture(), ...ORDER_STATUSES.map((status, index) =>
      product("matrix-" + index, index % 2 ? "physical" : "digital_download", {
        status, payment_mode: ["live", "sandbox", "free", null][index % 4],
        shipping_name: index % 2 ? "Needle customer" : "Other customer",
      }))];
    const legacyCategories = ["all", "store_product", "competition", "mixed", "unclassified"] as const;
    const modes = ["all", "live", "sandbox", "free", "unknown"] as const;
    const actions = ["all", "payment_review", "refund_review", "parcel_review"] as const;
    const statuses = [undefined, ...ORDER_STATUSES];
    let cases = 0;
    for (const category of legacyCategories) for (const paymentMode of modes)
      for (const action of actions) for (const status of statuses)
        for (const search of ["", "needle", " no match "]) for (const offset of [0, 2]) {
          // R46 oracle: original domain, payment-mode and action predicates.
          const matching = filterOrders(rows.map(row => ({...row, ...classifyOrderBusinessDomain(row)})), search)
            .filter(row => {
              const mode = String(row.payment_mode ?? "").trim().toLowerCase() || "unknown";
              if (category !== "all" && row.business_domain !== category) return false;
              if (paymentMode !== "all" && mode !== paymentMode) return false;
              if (action === "payment_review" && row.status !== "pending_review") return false;
              if (action === "refund_review" && row.status !== "refund_requested") return false;
              if (action === "parcel_review" && !(row.business_domain === "store_product" &&
                merchantOrderPresentationKind({...row,order_entitlements:normalizeMerchantOrderEntitlements(row.order_entitlements)}) === "physical" && ["paid","packed","shipped"].includes(row.status))) return false;
              return true;
            });
          const selected = matching.filter(row => !status || row.status === status)
            .sort((a,b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
          const status_counts = counts(Object.fromEntries(ORDER_STATUSES.map(s => [s, matching.filter(row => row.status === s).length])));
          const actual = selectPersistedMerchantOrderPage(rows, {category,paymentMode,action,status,search,offset,limit:2}, true);
          expect(actual).toEqual({ids:selected.slice(offset,offset+2).map(row=>row.id),total:selected.length,status_counts});
          cases++;
        }
    expect(cases).toBe(7200);
  }, 20000);

  it("preserves all legacy domain categories and retains all orders", async () => {
    expect((await list()).total).toBe(11);
    expect(sort(ids(await list({category:"store_product"})))).toEqual(sort(["a-paid","b-verified-free","c-free-stamp","d-sandbox","e-unknown","i-digital","j-zero-live","k-unverified"]));
    expect(ids(await list({category:"competition"}))).toEqual(["f-comp"]);
    expect(ids(await list({category:"mixed"}))).toEqual(["g-mixed"]);
    expect(ids(await list({category:"unclassified"}))).toEqual(["h-unclassified"]);
  });
  it("includes verified free claims and other free-stamped orders by recorded mode, not zero value or inferred identity", async () => {
    const r=await list({category:"store_product",paymentMode:"free"});
    expect(sort(ids(r))).toEqual(["b-verified-free","c-free-stamp"]);
    expect(r.total).toBe(2); expect(r.status_counts.paid).toBe(2);
    expect(r.rows.every(row=>orderIsFree(row)&&row.total_cents===0)).toBe(true);
    expect(r.rows.every(row=>!("free_claims" in row))).toBe(true);
    expect(r.rows.find(row=>row.id==="b-verified-free")?.order_family).toBe("free_claim");
    expect(r.rows.find(row=>row.id==="c-free-stamp")?.order_family).toBe("review");
    expect(ids(await list({paymentMode:"live"}))).toContain("j-zero-live");
    expect(ids(await list({paymentMode:"sandbox"}))).toEqual(["d-sandbox"]);
    expect(ids(await list({paymentMode:"unknown"}))).toEqual(["e-unknown"]);
  });
  it("rejects invalid and still-deferred family facets before any database read", async () => {
    for (const data of [{category:"membership"},{category:"flex_league"},{category:"paid_product"},{paymentMode:"paid"},{limit:101},{offset:-1},{fromDate:"2026-02-30"},{fromDate:"2026-11-25",throughDate:"2026-11-24"}]) {
      await expect(list(data)).rejects.toThrow();
    }
    expect(db.calls).toEqual([]);
  });
  it("preserves legacy saved views and accepts only the two new R47 read-only facets", () => {
    const base={id:"saved",name:"Saved",status:"paid",category:"store_product",paymentMode:"free",action:"all",fromDate:"2026-11-25",throughDate:"2026-11-25"};
    expect(parseSavedMerchantOrderViews(JSON.stringify([base,{...base,category:"free_claim"},{...base,category:"review"},{...base,paymentMode:"unknown"},{...base,category:"membership"}]))).toEqual([base,{...base,category:"free_claim"},{...base,category:"review"},{...base,paymentMode:"unknown"}]);
  });
  it("filters FK-bound free claims, never zero or a free stamp alone; returns no raw claim rows", async () => {
    db.rows.push(product("conflict", "digital_download", {payment_mode:"live", total_cents:0, free_claims:[{id:"claim-conflict"}]}));
    db.rows.push(product("missing-line", "digital_download", {payment_mode:"free",total_cents:0,free_claims:[{id:"claim-missing-line"}],order_items:[]}));
    db.rows.push(product("malformed-claim", "digital_download", {payment_mode:"free",total_cents:0,free_claims:[{id:""}]}));
    const corruptions = [
      {id:"variant-conflict",claim:{variant_id:"physical"}},
      {id:"foreign-claim",claim:{order_id:"another-order"}},
      {id:"foreign-line",line:{order_id:"another-order"}},
      {id:"positive-line",line:{unit_price_cents:1}},
      {id:"multiple-units",line:{quantity:2}},
      {id:"missing-variant",claim:{variant_id:undefined}},
      {id:"extra-line",extra:true},
    ];
    for(const c of corruptions){
      const row=product(c.id,"digital_download",{payment_mode:"free",total_cents:0,free_claims:[{id:"claim-"+c.id,order_id:c.id,variant_id:"digital_download",...c.claim}]});
      row.order_items[0]={...row.order_items[0],...c.line};
      if(c.extra)row.order_items.push({...row.order_items[0],id:c.id+"-extra"});
      db.rows.push(row);
    }
    const r=await list({category:"free_claim",limit:1});
    expect(ids(r)).toEqual(["b-verified-free"]);expect(r.total).toBe(1);expect(r.status_counts.paid).toBe(1);
    expect(r.rows[0].order_family).toBe("free_claim");expect(r.rows[0]).not.toHaveProperty("free_claims");
    expect(JSON.stringify(r)).not.toContain("claim-1");
    expect(sort(ids(await list({category:"review"})))).toEqual(sort(["c-free-stamp","h-unclassified","j-zero-live","conflict","missing-line","malformed-claim",...corruptions.map(c=>c.id)]));
    const legacy=await list({category:"store_product"});
    expect(corruptions.every(c=>ids(legacy).includes(c.id))).toBe(true);
    db.changedClaim=true;await expect(list({category:"free_claim"})).rejects.toThrow(/source evidence changed/);
  });
  it("filters payment, refund and physical parcel review; no mixed, digital or unverified parcel candidates", async () => {
    expect(ids(await list({action:"payment_review"}))).toEqual(["d-sandbox"]);
    expect(ids(await list({action:"refund_review"}))).toEqual(["e-unknown"]);
    expect(ids(await list({action:"parcel_review"}))).toEqual(["a-paid"]);
  });
  it("uses Malaysia-day boundaries and case-insensitive customer search before paging", async () => {
    db.rows.push(product("before", "physical",{created_at:"2026-11-24T15:59:59.999Z",shipping_name:"Needle"}),product("inside","physical",{created_at:"2026-11-25T15:59:59.999Z",shipping_name:"Needle"}),product("after","physical",{created_at:"2026-11-25T16:00:00.000Z",shipping_name:"Needle"}));
    const r=await list({fromDate:"2026-11-25",throughDate:"2026-11-25",search:"  NEEDLE  ",limit:1});
    expect(ids(r)).toEqual(["inside"]);expect(r.total).toBe(1);
  });
  it("returns complete counts across 500-row scan pages and uses stable detail order across pages", async () => {
    db.rows=Array.from({length:505},(_,i)=>product("row-"+String(i).padStart(3,"0"),"digital_download",{payment_mode:"free",total_cents:0,status:i%2?"pending_review":"paid"}));
    const req={category:"store_product",paymentMode:"free",status:"paid",limit:100};
    const p0=await list(req),p1=await list({...req,offset:100}),p2=await list({...req,offset:200}),past=await list({...req,offset:300});
    expect([p0.total,p1.total,p2.total,past.total]).toEqual([253,253,253,253]);
    expect([p0.rows.length,p1.rows.length,p2.rows.length,past.rows.length]).toEqual([100,100,53,0]);
    expect(new Set([...ids(p0),...ids(p1),...ids(p2)]).size).toBe(253);
    expect(ids(p0).slice(0,3)).toEqual(["row-504","row-502","row-500"]);
    expect(p0.status_counts).toMatchObject({all:505,paid:253,pending_review:252});
    for(const page of [p1,p2,past])expect(page.status_counts).toEqual(p0.status_counts);
    expect(db.calls.some(c=>c.columns.startsWith("id, created_at")&&c.range?.[0]===500)).toBe(true);
    expect(db.calls.filter(c=>c.columns.startsWith("id, created_at")).every(c=>JSON.stringify(c.orders)===JSON.stringify([["created_at",false],["id",false]]))).toBe(true);
  });
  it("keeps unfiltered exact-count pagination and equivalent filtered counts consistent, including zero tabs", async () => {
    const plain=await list({status:"paid",limit:2});
    const scoped=await list({search:"Fixture customer",status:"paid",limit:2});
    expect(ids(scoped)).toEqual(ids(plain));expect(scoped.total).toBe(plain.total);
    expect(plain.status_counts).toEqual(counts({paid:9,pending_review:1,refund_requested:1}));
    expect(scoped.status_counts).toEqual(plain.status_counts);
  });
  it("returns numeric zero counts for empty results and status tabs without a matching order", async () => {
    const r=await list({category:"competition",status:"pending"});
    expect(ids(r)).toEqual([]);expect(r.total).toBe(0);expect(r.status_counts).toEqual(counts({paid:1}));
    const empty=await list({search:"no such order"});
    expect(empty.total).toBe(0);expect(empty.status_counts).toEqual(counts({}));
    const direct=selectMerchantOrderPage([], {category:"all",paymentMode:"all",action:"all",offset:0,limit:50});
    expect(direct.status_counts).toEqual(counts({}));
  });
  it("rejects a truncated selector scan and unavailable count/scan/detail reads rather than inventing totals", async () => {
    expect(()=>selectMerchantOrderPage([], {category:"all",paymentMode:"all",action:"all",offset:0,limit:50},false)).toThrow(/safe read limit/);
    db.failCount=true;await expect(list()).rejects.toThrow(/could not be counted/);db.failCount=false;
    db.failScan=true;await expect(list({category:"store_product"})).rejects.toThrow(/Scan outage/);db.failScan=false;
    db.missingDetail=true;await expect(list({category:"store_product"})).rejects.toThrow(/Orders changed/);
  });
  it("restricts the store-manager all tab and counts, and denies unrelated facets before order queries", async () => {
    db.roles = ["store_manager"];
    const r = await list({ category: "all", limit: 50 });
    expect(ids(r)).not.toContain("f-comp");
    expect(ids(r)).not.toContain("g-mixed");
    expect(ids(r)).not.toContain("h-unclassified");
    expect(r.total).toBe(db.rows.length - 3);
    expect(r.status_counts.all).toBe(r.total);
    for (const category of ["competition", "mixed", "unclassified"]) {
      db.calls = [];
      await expect(list({ category })).rejects.toThrow(/outside the authorized store scope/);
      expect(db.calls.map(c => c.table)).toEqual(["user_roles"]);
    }
  });

  it("authorizes existing staff roles, denies unrelated role and role-read failures before order reads", async () => {
    for(const role of ["admin","super_admin","store_manager"]){db.roles=[role];expect((await list({limit:1})).rows).toHaveLength(1);}
    db.roles=["moderator"];db.calls=[];await expect(list()).rejects.toThrow(/Staff access required/);expect(db.calls.map(c=>c.table)).toEqual(["user_roles"]);
    db.failRole=true;db.calls=[];await expect(list()).rejects.toThrow(/Role outage/);expect(db.calls.map(c=>c.table)).toEqual(["user_roles"]);
  });
});
