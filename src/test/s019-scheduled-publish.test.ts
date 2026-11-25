/**
 * Spec 019 T104 — scheduled product publish goes through the authority, never
 * straight SQL. The service client is mocked; no network.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({
  writes: [] as Array<{ table: string; op: string; arg?: unknown }>,
  products: null as unknown,
  recentBlocked: null as unknown,
  rpcResult: { ok: true, product_id: "p1" } as unknown,
  atomicAudits:[] as Array<Record<string,unknown>>,
  readback:"verified" as "verified"|"superseded"|"unavailable",
  published:vi.fn(),
}));

vi.mock("@/lib/store/product-rail-management.server",()=>({
  readPublicationState:vi.fn(async(id:string)=>({product:{id,...state.products as object},proof:{
    revision:"a".repeat(32),configuration_revision:"b".repeat(32),publication_revision:"c".repeat(32),
    effective:{hitpay:true,whatsapp:false,duitnow:false},blockers:[],rails:[],
  }})),
  readPublicationSnapshot:vi.fn(async(id:string)=>{
    if(state.readback==="unavailable")throw new Error("readback unavailable");
    return {product:{id,...state.products as object},publication_revision:(state.readback==="verified"?"d":"e").repeat(32)};
  }),
}));
vi.mock("@/lib/store/publish-effects.server",()=>({onProductPublished:state.published,onProductUnpublished:vi.fn()}));
vi.mock("@/integrations/supabase/client.server", () => {
  const result = (table: string, op: string) => {
    if (table === "products") return { data: state.products, error: null };
    if (table === "store_audit_log" && op === "select") return { data: state.recentBlocked, error: null };
    return { data: null, error: null };
  };
  const chain = (table: string, op: string): any => {
    const p: any = Promise.resolve().then(() => result(table, op));
    for (const m of ["select", "eq", "in", "order", "limit", "gte", "lte", "not"]) p[m] = () => chain(table, op);
    p.maybeSingle = () => Promise.resolve(result(table, op));
    p.single = () => Promise.resolve(result(table, op));
    return p;
  };
  const from = (table: string) => ({
    select: () => chain(table, "select"),
    insert: (arg: unknown) => {
      state.writes.push({ table, op: "insert", arg });
      return Promise.resolve({ data: null, error: null });
    },
    update: (arg: unknown) => {
      state.writes.push({ table, op: "update", arg });
      return Promise.resolve({ data: null, error: null });
    },
  });
  const rpc = (fn: string, args: unknown) => {
    state.writes.push({ table: `rpc:${fn}`, op: "rpc", arg: args });
    const receipt=state.rpcResult as Record<string,unknown>;
    if(fn==="publish_product_atomic"&&receipt?.ok===true&&typeof receipt.audit_id==="string"){
      state.products={...state.products as object,status:"published",is_active:true,catalog_visible:true};
      state.atomicAudits.push({id:receipt.audit_id,actor:(args as Record<string,unknown>)._actor,
        action:"store.product_publish",operation_key:(args as Record<string,unknown>)._operation_key});
    }
    return Promise.resolve({ data: state.rpcResult, error: null });
  };
  return { supabaseAdmin: { from, rpc } };
});

import {
  SCHEDULED_PUBLISH_BLOCKED_ACTION,
  isScheduledPublishBlockedAuditDue,
  isPrivateQaFixture,
  publishScheduledProduct,
} from "@/lib/store/product-authority.server";

const READY = {
  title: "Obsidian Jersey",
  slug: "obsidian-jersey",
  description: "A heavyweight training layer for disciplined warm-ups.",
  price_cents: 25980,
  product_kind: "physical",
  billing_model:"one_time",inventory_policy:"finite",status:"scheduled",is_active:false,catalog_visible:false,
  product_images: [{ url: "https://cdn.example.com/a.jpg", alt: "Product front" }],
  product_variants: [{ size: "M", color: "Black", stock: 5, price_cents: 25980 }],
};

const NOT_READY = { title: "Draft", product_kind: "physical" };

const auditInserts = (action: string) =>
  state.writes.filter(
    (w) => w.table === "store_audit_log" && w.op === "insert" && (w.arg as { action?: string })?.action === action,
  );
const rpcCalls = () => state.writes.filter((w) => w.op === "rpc");

beforeEach(() => {
  state.writes.length = 0;
  state.products = null;
  state.recentBlocked = null;
  state.rpcResult = {ok:true,audit_id:"55555555-5555-4555-8555-555555555555",changed:true,
    committed_changed:true,replayed:false,revision:"d".repeat(32)};
  state.atomicAudits=[];state.readback="verified";state.published.mockReset().mockResolvedValue(undefined);
});

describe("T104 publishScheduledProduct", () => {
  it("ready → publishes exact persisted state with a system operation key and atomic actor-NULL receipt", async () => {
    state.products = READY;
    const res = await publishScheduledProduct("p1");
    expect(res).toEqual({ ok: true, productId: "p1" });
    // Publish effects may call their own unrelated RPCs after the product transaction.
    const publicationCalls = rpcCalls().filter((w) => w.table === "rpc:publish_product_atomic");
    expect(publicationCalls).toHaveLength(1);
    expect(publicationCalls[0]).toMatchObject({ table: "rpc:publish_product_atomic", arg: { _product_id: "p1", _actor: null,
      _product_revision:"a".repeat(32),_configuration_revision:"b".repeat(32),_publication_revision:"c".repeat(32),
      _effective:{hitpay:true,whatsapp:false,duitnow:false},_operation_key:expect.any(String),_confirmation:null} });
    expect(Object.keys(publicationCalls[0].arg as object)).toHaveLength(8);
    expect(state.atomicAudits).toHaveLength(1);
    expect(state.atomicAudits[0].actor).toBeNull();
    expect(auditInserts("store.product_publish")).toHaveLength(0);
    expect(state.published).toHaveBeenCalledTimes(1);
    expect(state.published).toHaveBeenCalledWith("p1",{userId:null});
  });

  it("ready QA fixture remains private with a blocked audit and no publish RPC", async () => {
    state.products = { ...READY, slug: "qa-ramadan-training-plan" };
    const res = await publishScheduledProduct("qa-id");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reasons).toContain("qa_fixture_private");
    expect(rpcCalls()).toHaveLength(0);
    expect(auditInserts(SCHEDULED_PUBLISH_BLOCKED_ACTION)).toHaveLength(1);
  });

  it("QA fixture matching blocks only explicit QA markers", () => {
    expect(isPrivateQaFixture({ slug: "qa-training-tee" })).toBe(true);
    expect(isPrivateQaFixture({ slug: "QA_private" })).toBe(true);
    expect(isPrivateQaFixture({ title: "[QA] Fixture" })).toBe(true);
    expect(isPrivateQaFixture({ title: "QA test Product" })).toBe(true);
    expect(isPrivateQaFixture({ title: "Quality Assurance Program", slug: "quality-assurance" })).toBe(false);
    expect(isPrivateQaFixture({ title: "Quarter-final Adidas Gear", slug: "quarter-final" })).toBe(false);
  });

  it("not ready → stays scheduled, no RPC, writes one blocked audit", async () => {
    state.products = NOT_READY;
    const res = await publishScheduledProduct("p1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reasons.length).toBeGreaterThan(0);
    expect(rpcCalls()).toHaveLength(0);
    const blocked = auditInserts(SCHEDULED_PUBLISH_BLOCKED_ACTION);
    expect(blocked).toHaveLength(1);
    expect((blocked[0].arg as { actor: unknown }).actor).toBeNull();
  });

  it("a second blocked run within 24h writes no audit row", async () => {
    state.products = NOT_READY;
    state.recentBlocked = { created_at: new Date().toISOString() };
    const res = await publishScheduledProduct("p1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.audited).toBe(false);
    expect(auditInserts(SCHEDULED_PUBLISH_BLOCKED_ACTION)).toHaveLength(0);
  });

  it("requires a complete typed atomic receipt before reporting a scheduled publication",async()=>{
    state.products=READY;state.rpcResult={ok:true};
    await expect(publishScheduledProduct("p1")).rejects.toMatchObject({code:"publication_result_invalid"});
    expect(state.atomicAudits).toHaveLength(0);
    expect(auditInserts("store.product_publish")).toHaveLength(0);
    expect(state.published).not.toHaveBeenCalled();
  });

  it.each(["superseded","unavailable"] as const)("reports committed publication with %s readback as unverified",async(readback)=>{
    state.products=READY;state.readback=readback;
    const warning=vi.spyOn(console,"warn").mockImplementation(()=>undefined);
    try{
      expect(await publishScheduledProduct("p1")).toEqual({ok:false,productId:"p1",audited:true,
        reasons:["publication_readback_"+readback]});
      expect(state.atomicAudits).toHaveLength(1);
    }finally{warning.mockRestore();}
  });

  it.each([false,true])("does not repeat effects for an unchanged receipt (replayed=%s)",async(replayed)=>{
    state.products=READY;
    state.rpcResult={ok:true,audit_id:"55555555-5555-4555-8555-555555555555",changed:false,
      committed_changed:replayed,replayed,revision:"d".repeat(32)};
    expect(await publishScheduledProduct("p1")).toEqual({ok:true,productId:"p1"});
    expect(state.published).not.toHaveBeenCalled();
  });

  it("a blocked run older than 24h writes again", async () => {
    state.products = NOT_READY;
    state.recentBlocked = { created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() };
    await publishScheduledProduct("p1");
    expect(auditInserts(SCHEDULED_PUBLISH_BLOCKED_ACTION)).toHaveLength(1);
  });

  it("isScheduledPublishBlockedAuditDue windows correctly", () => {
    const now = new Date("2026-10-10T12:00:00Z");
    expect(isScheduledPublishBlockedAuditDue(null, now)).toBe(true);
    expect(isScheduledPublishBlockedAuditDue("2026-10-10T11:00:00Z", now)).toBe(false);
    expect(isScheduledPublishBlockedAuditDue("2026-10-09T11:00:00Z", now)).toBe(true);
  });
});

describe("T104 route + migration wiring", () => {
  const route = readFileSync("src/routes/api/public/hooks/publish-due-products.ts", "utf8");
  const migration = readFileSync("supabase/migrations/20261009200200_s019_scheduled_publish_atomic.sql", "utf8");

  it("the route requires cron auth first and calls the authority per due product", () => {
    expect(route).toContain("await requireCronAuth(request)");
    expect(route.indexOf("await requireCronAuth(request)")).toBeLessThan(route.indexOf("publishScheduledProduct(row.id)"));
    expect(route).toContain('eq("status", "scheduled")');
    expect(route).toContain('lte("publish_at", nowIso)');
    expect(route).toContain("publishScheduledProduct(row.id)");
  });

  it("the migration drops the products branch and never flips products in SQL", () => {
    expect(migration).not.toContain("UPDATE public.products");
    expect(migration).toContain("UPDATE public.store_collections");
    expect(migration).toContain("UPDATE public.store_homepage_sections");
  });

  it("keeps the hardened search_path, the signature and the REVOKE", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = public, pg_temp");
    const fnStart = migration.indexOf("CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()");
    const fnBody = migration.slice(fnStart, migration.indexOf("$$;", fnStart));
    expect(fnBody).not.toContain("SET search_path TO 'public'");
    expect(migration).toContain("REVOKE EXECUTE ON FUNCTION public.process_scheduled_store_publishes()");
  });

  it("schedules ilwir-publish-due-products every 5 minutes with no secret literal", () => {
    expect(migration).toContain("'ilwir-publish-due-products'");
    expect(migration).toContain("'*/5 * * * *'");
    expect(migration).toContain("net.http_post");
    expect(migration).toContain("hooks/publish-due-products");
    expect(migration).toContain("vault.decrypted_secrets where name='cron_secret'");
    expect(migration).toContain("cron.unschedule");
  });
});
