/**
 * Spec 015 AD-2 / T012 — ONE product authority (server-only).
 *
 * Admin UI, MCP tools and Ask ILWIR all funnel product writes through these
 * six functions. The module is the single place that:
 *   - runs the staff check BEFORE any write (admin / store_manager, with the
 *     same admin -> super_admin expansion the existing `assertStaff` uses);
 *   - uses the service client only after that check;
 *   - writes one `store_audit_log` row per mutation (via the existing
 *     `logAdminMutation` writer — no second audit path is invented);
 *   - owns the three visibility flags (`is_active`, `status`,
 *     `catalog_visible`) so a draft can never become visible through an edit
 *     and a publish/unpublish can never leave them half-set.
 *
 * T013 replaces `publishProduct`'s single UPDATE with the atomic
 * `publish_product_atomic` RPC; until then the single statement IS the contract.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { mutationKey } from "@/lib/store/mutation-protocol";
import { normalizeVariantInput, type VariantInput } from "@/lib/store-variant-input";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  evaluatePublishReadiness,
  type ProductCatalogTruth,
} from "@/lib/store-product-truth";
import { refuseKindChangeIfOrdered, restorePatch } from "@/lib/product-lifecycle";
import {
  SKU_CONFLICT_MESSAGE,
  isSkuConflictError,
  normalizeSku,
} from "@/lib/store-product-editor";
import { logAdminMutation } from "@/lib/mcp/tools/_admin-audit";
import * as staffGuard from "@/lib/staff-guard.server";

/** The caller's authenticated context. `supabase` is the user-scoped client. */
export type ProductAuthorityContext = {
  supabase: SupabaseClient;
  userId: string;
};

/** The effective staff set for store writes: allowed roles + super_admin. */
const STORE_WRITE_ROLES = staffGuard.STORE_WRITE_ROLES;

/** Columns the authority always owns — a caller may never set them directly. */
const VISIBILITY_KEYS = ["is_active", "status", "catalog_visible"] as const;
const PROTECTED_KEYS = [
  "id",
  "created_at",
  "updated_at",
  "version_id",
  "draft_of",
  "archived_at",
] as const;

export class StaffAccessError extends Error {
  status = 403;
  code = "STAFF_REQUIRED";
  constructor() {
    super("Staff access required");
    this.name = "StaffAccessError";
  }
}

export class PublishNotReadyError extends Error {
  status = 422;
  code = "PUBLISH_NOT_READY";
  reasons: string[];
  constructor(reasons: string[]) {
    super(`Can't publish product: ${reasons.join(", ")}`);
    this.name = "PublishNotReadyError";
    this.reasons = reasons;
  }
}

/**
 * One staff authority, not two: this delegates to `src/lib/staff-guard.server.ts`
 * (which `admin.functions.ts` also uses), so the role set and the
 * admin→super_admin expansion can never drift between the admin UI path and
 * the MCP/chat path. The guard's own 403 error is normalised to this module's
 * `StaffAccessError` so callers keep one error shape.
 */
async function assertStaff(ctx: ProductAuthorityContext): Promise<string[]> {
  try {
    return await staffGuard.assertStaff(ctx.userId, STORE_WRITE_ROLES);
  } catch (error) {
    if (error instanceof staffGuard.StaffAccessError) throw new StaffAccessError();
    throw error;
  }
}

export type StoreMutationInput = {
  productId: string;
  tool: "store_update_product_draft" | "store_update_live_product" | "store_manage_product_media" | "store_set_product_active";
  patch: Record<string, unknown>;
};

type MutationPreview = {
  mode: "preview";
  diff: Record<string, { before: unknown; after: unknown }>;
  diffHash: string;
};

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

async function readMutation(input: StoreMutationInput, ctx: ProductAuthorityContext) {
  await assertStaff(ctx);
  for (const key of Object.keys(input.patch)) {
    if ((PROTECTED_KEYS as readonly string[]).includes(key)
      || ((VISIBILITY_KEYS as readonly string[]).includes(key) && input.tool !== "store_set_product_active")) {
      throw new Error("protected_field");
    }
  }
  const { data, error } = await supabaseAdmin.from("products").select("*").eq("id", input.productId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("not_found");
  const before = data as unknown as Record<string, unknown>;
  const diff = Object.fromEntries(Object.entries(input.patch).filter(([key, value]) =>
    canonicalJson(before[key]) !== canonicalJson(value)).map(([key, value]) => [key, { before: before[key] ?? null, after: value }]));
  const diffHash = createHash("sha256").update(canonicalJson({ actor: ctx.userId, product: input.productId,
    tool: input.tool, before, patch: input.patch })).digest("hex");
  return { before, diff, diffHash };
}

/** Authorized disclosure only; preview never invokes a write or grants a capability. */
export async function previewMutation(input: StoreMutationInput, ctx: ProductAuthorityContext): Promise<MutationPreview> {
  const { diff, diffHash } = await readMutation(input, ctx);
  return { mode: "preview", diff, diffHash };
}

/** Current authority + optimistic snapshot, followed by one database-owned mutation/audit transaction. */
export async function confirmMutation(input: StoreMutationInput & { diffHash: string }, ctx: ProductAuthorityContext) {
  const current = await readMutation(input, ctx);
  const key = mutationKey(input.tool, input.productId, input.diffHash);
  if (current.diffHash !== input.diffHash) {
    // A successful retry has a different current row: consult durable operation identity
    // before declaring stale, but never before rechecking this caller's current role.
    const { data: prior, error } = await supabaseAdmin.from("store_audit_log")
      .select("id,actor,action,entity_id").eq("idempotency_key" as never, key).maybeSingle();
    if (error) throw new Error(error.message);
    if (prior && prior.actor === ctx.userId && prior.entity_id === input.productId && prior.action === `mcp.${input.tool}`) {
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string, args: Record<string, unknown>,
  ) => PromiseLike<{ data: { changed: boolean; audit_id: string | null } | null; error: { message: string } | null }>;
  const { data, error } = await rpc("confirm_store_product_mutation", {
    p_product_id: input.productId, p_actor: ctx.userId, p_tool: input.tool,
    p_before: current.before, p_patch: input.patch, p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return { mode: "applied" as const, changed: data.changed, audit_id: data.audit_id };
}

/**
 * 021 T039 — confirmed safe delete on the same preview/confirm protocol. The preview reads the product
 * and returns the removal it would make, writing nothing. The confirm re-checks current staff, refuses a
 * changed product (stale_preview), and calls the database-owned confirm_store_product_delete, which
 * writes one audit row keyed by idempotency_key. Products with any order history are refused there.
 */
const DELETE_TOOL = "store_delete_product" as const;

async function readDelete(productId: string, ctx: ProductAuthorityContext) {
  await assertStaff(ctx);
  const { data, error } = await supabaseAdmin.from("products").select("*").eq("id", productId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("not_found");
  const before = data as unknown as Record<string, unknown>;
  const diffHash = createHash("sha256").update(canonicalJson({ actor: ctx.userId, product: productId,
    tool: DELETE_TOOL, before })).digest("hex");
  return { before, diffHash };
}

export async function previewDelete(productId: string, ctx: ProductAuthorityContext) {
  const { before, diffHash } = await readDelete(productId, ctx);
  const summary = { id: before.id ?? null, title: before.title ?? null, status: before.status ?? null };
  return {
    mode: "preview" as const,
    diff: { deleted: { before: summary, after: null } } as Record<string, { before: unknown; after: unknown }>,
    diffHash,
  };
}

export async function confirmDelete(input: { productId: string; diffHash: string }, ctx: ProductAuthorityContext) {
  const key = mutationKey(DELETE_TOOL, input.productId, input.diffHash);
  let current: Awaited<ReturnType<typeof readDelete>> | null = null;
  try {
    current = await readDelete(input.productId, ctx);
  } catch (error) {
    // Current staff authority is checked inside readDelete and still propagates; only a gone product is handled here.
    if (!(error instanceof Error && error.message === "not_found")) throw error;
  }
  if (!current || current.diffHash !== input.diffHash) {
    // A successful retry removes the product, so consult the durable operation identity before declaring stale.
    const { data: prior, error } = await supabaseAdmin.from("store_audit_log")
      .select("id,actor,action,entity_id").eq("idempotency_key" as never, key).maybeSingle();
    if (error) throw new Error(error.message);
    if (prior && prior.actor === ctx.userId && prior.entity_id === input.productId
      && prior.action === `mcp.${DELETE_TOOL}`) {
      return { mode: "applied" as const, outcome: "deleted" as const, changed: false, audit_id: prior.id };
    }
    if (!current) return { mode: "applied" as const, outcome: "not_found" as const, changed: false, audit_id: null };
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string, args: Record<string, unknown>,
  ) => PromiseLike<{ data: { outcome: string; changed: boolean; audit_id: string | null } | null; error: { message: string } | null }>;
  const { data, error } = await rpc("confirm_store_product_delete", {
    p_product_id: input.productId, p_actor: ctx.userId, p_tool: DELETE_TOOL, p_before: current.before, p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return { mode: "applied" as const, outcome: data.outcome, changed: data.changed, audit_id: data.audit_id };
}

/** One `store_audit_log` row per legacy mutation, reusing the existing writer. */
async function auditProductMutation(
  ctx: ProductAuthorityContext,
  action: string,
  targetId: string | null,
  before: unknown,
  after: unknown,
): Promise<void> {
  try {
    await logAdminMutation(supabaseAdmin, ctx.userId, action, {
      tool: "product_authority",
      table: "products",
      rowCount: targetId ? 1 : 0,
      extra: { entity_id: targetId, before: before ?? null, after: after ?? null },
    });
  } catch (e) {
    // Audit must never block the mutation it records (codebase policy).
    console.warn("[product-authority] audit failed", e);
  }
}

function stripKeys(input: Record<string, unknown>, keys: readonly string[]) {
  const out: Record<string, unknown> = { ...input };
  for (const key of keys) delete out[key];
  return out;
}

async function countOrderLinesForProduct(productId: string): Promise<number> {
  const { data: variants, error: variantError } = await supabaseAdmin
    .from("product_variants")
    .select("id")
    .eq("product_id", productId);
  if (variantError) throw new Error(variantError.message);
  const ids = (variants ?? []).map((variant: { id: string }) => variant.id);
  if (ids.length === 0) return 0;
  const { count, error } = await supabaseAdmin
    .from("order_items")
    .select("id", { count: "exact", head: true })
    .in("variant_id", ids);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * Create a product as a DRAFT. Visibility is forced off in the same payload —
 * there is no code path here that can insert a visible draft.
 */
export async function createProductDraft(
  input: Record<string, unknown>,
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const payload = stripKeys(input, PROTECTED_KEYS);
  payload.is_active = false;
  payload.status = "draft";
  payload.catalog_visible = false;
  const { data: row, error } = await supabaseAdmin
    .from("products")
    .insert(payload as any)
    .select()
    .single();
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_draft_create", row?.id ?? null, null, row);
  return row;
}

/**
 * Update a product's content without ever touching its visibility. A row that
 * is currently a draft therefore stays a draft; a published row keeps its
 * published flags. Kind changes on an ordered product are refused.
 */
export async function updateProductDraft(
  input: Record<string, unknown> & { id: string },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { id, ...rest } = input;
  const payload = stripKeys(rest, [...PROTECTED_KEYS, ...VISIBILITY_KEYS]);

  const { data: before, error: readError } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!before) throw new Error("Product not found");

  const orderLineCount = await countOrderLinesForProduct(id);
  const kindGate = refuseKindChangeIfOrdered({
    beforeKind: (before as { product_kind?: string | null }).product_kind,
    nextKind: (payload as { product_kind?: string | null }).product_kind,
    orderLineCount,
  });
  if (!kindGate.ok) throw new Error(kindGate.message);

  const { data: row, error } = await supabaseAdmin
    .from("products")
    .update(payload as any)
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_draft_update", id, before, row);
  return row;
}

/** Replace a product's variant set (upsert by id, remove the ones dropped). */
export async function setVariants(
  input: { productId: string; variants: Array<Record<string, unknown>> },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { productId, variants } = input;

  const { data: before, error: readError } = await supabaseAdmin
    .from("product_variants")
    .select("*")
    .eq("product_id", productId);
  if (readError) throw new Error(readError.message);

  const keepIds = new Set<string>();
  const toUpsert = variants.map((variant) => {
    const { id, ...rest } = variant as { id?: unknown };
    if (typeof id === "string") keepIds.add(id);
    const row: Record<string, unknown> = {
      ...(typeof id === "string" ? { id } : {}),
      ...rest,
      product_id: productId,
    };
    // D-01: blank SKU -> NULL so blank-SKU variants never collide on the
    // product_variants_sku_key unique constraint.
    if ("sku" in row) row.sku = normalizeSku(row.sku);
    return row;
  });

  let rows: unknown[] = [];
  if (toUpsert.length > 0) {
    const { data, error } = await supabaseAdmin
      .from("product_variants")
      .upsert(toUpsert as any)
      .select();
    if (error) {
      if (isSkuConflictError(error)) throw new Error(SKU_CONFLICT_MESSAGE);
      throw new Error(error.message);
    }
    rows = data ?? [];
  }

  const dropped = (before ?? [])
    .map((variant: { id: string }) => variant.id)
    .filter((id) => !keepIds.has(id));
  if (dropped.length > 0) {
    const { error } = await supabaseAdmin.from("product_variants").delete().in("id", dropped);
    if (error) throw new Error(error.message);
  }

  await auditProductMutation(ctx, "store.product_variants_set", productId, before, rows);
  return rows;
}

/**
 * 021 T042 / FR-026 — confirmed, atomic variant replacement. Preview reads the current set and returns the
 * replacement, writing nothing. Confirm re-checks staff, refuses a changed set (stale_preview), and calls
 * confirm_store_variant_set, which validates first and applies or rolls back the whole set in one transaction.
 */
const VARIANTS_TOOL = "store_set_variants" as const;

type VariantsRequest = { productId: string; variants: VariantInput[]; clear: boolean };

async function readVariantSet(productId: string, ctx: ProductAuthorityContext): Promise<Record<string, unknown>[]> {
  await assertStaff(ctx);
  const { data: product, error: productError } = await supabaseAdmin
    .from("products")
    .select("id")
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error(productError.message);
  if (!product) throw new Error("not_found");
  const { data, error } = await supabaseAdmin
    .from("product_variants")
    .select("*")
    .eq("product_id", productId)
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}

function variantSetHash(ctx: ProductAuthorityContext, request: VariantsRequest, before: unknown[]) {
  return createHash("sha256").update(canonicalJson({ actor: ctx.userId, product: request.productId,
    tool: VARIANTS_TOOL, before, variants: normalizeVariantInput(request.variants), clear: request.clear })).digest("hex");
}

export async function previewVariants(request: VariantsRequest, ctx: ProductAuthorityContext) {
  const before = await readVariantSet(request.productId, ctx);
  return {
    mode: "preview" as const,
    diff: { variants: { before, after: normalizeVariantInput(request.variants) } } as Record<
      string, { before: unknown; after: unknown }
    >,
    diffHash: variantSetHash(ctx, request, before),
  };
}

export async function confirmVariants(request: VariantsRequest & { diffHash: string }, ctx: ProductAuthorityContext) {
  const key = mutationKey(VARIANTS_TOOL, request.productId, request.diffHash);
  const before = await readVariantSet(request.productId, ctx);
  if (variantSetHash(ctx, request, before) !== request.diffHash) {
    // A successful retry has already moved the set, so consult the durable operation identity before stale.
    const { data: prior, error } = await supabaseAdmin.from("store_audit_log")
      .select("id,actor,action,entity_id").eq("idempotency_key" as never, key).maybeSingle();
    if (error) throw new Error(error.message);
    if (prior && prior.actor === ctx.userId && prior.entity_id === request.productId
      && prior.action === `mcp.${VARIANTS_TOOL}`) {
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string, args: Record<string, unknown>,
  ) => PromiseLike<{ data: { changed: boolean; audit_id: string | null } | null; error: { message: string } | null }>;
  const { data, error } = await rpc("confirm_store_variant_set", {
    p_product_id: request.productId, p_actor: ctx.userId, p_tool: VARIANTS_TOOL, p_before: before,
    p_variants: normalizeVariantInput(request.variants), p_clear: request.clear, p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return { mode: "applied" as const, changed: data.changed, audit_id: data.audit_id };
}

/**
 * Attach a digital asset to a product. Supersedes the current asset (version
 * bump, old row kept for audit) — the private object itself is never deleted.
 * `product_digital_assets` arrives in T020; callers depend on that migration.
 */
export async function attachDigitalAsset(
  input: {
    productId: string;
    storage_path: string;
    filename?: string | null;
    mime?: string | null;
    bytes?: number | null;
  },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { productId, ...asset } = input;

  const { error: clearError } = await (supabaseAdmin as any)
    .from("product_digital_assets")
    .update({ is_current: false })
    .eq("product_id", productId)
    .eq("is_current", true);
  if (clearError) throw new Error(clearError.message);

  const { data: current } = await (supabaseAdmin as any)
    .from("product_digital_assets")
    .select("version")
    .eq("product_id", productId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const version = Number((current as { version?: number } | null)?.version ?? 0) + 1;

  const { data: row, error } = await (supabaseAdmin as any)
    .from("product_digital_assets")
    .insert({ ...asset, product_id: productId, version, is_current: true, created_by: ctx.userId })
    .select()
    .single();
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_asset_attach", productId, null, row);
  return row;
}

async function readProductForReadiness(productId: string): Promise<ProductCatalogTruth> {
  const { data, error } = await supabaseAdmin
    .from("products")
    .select("*, product_images(url, alt), product_variants(size, color, stock, price_cents)")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Product not found");
  const product = data as ProductCatalogTruth;

  if ((product.product_kind ?? "") === "digital_download") {
    // The table lands in T020; tolerate a not-yet-applied schema by treating
    // it as "no asset" (which correctly refuses publish).
    try {
      const { data: assets, error: assetError } = await (supabaseAdmin as any)
        .from("product_digital_assets")
        .select("storage_path, is_current")
        .eq("product_id", productId);
      product.product_digital_assets = assetError ? [] : ((assets ?? []) as ProductCatalogTruth["product_digital_assets"]);
    } catch {
      product.product_digital_assets = [];
    }
  }
  return product;
}

/**
 * Publish: run readiness, then set the three visibility flags atomically.
 * Refuses (422 `PUBLISH_NOT_READY`) with every failing reason code.
 *
 * T013/FR-A04: the flags are moved by the `publish_product_atomic` RPC so a
 * published row can never be left catalog-invisible. The TS readiness gate still
 * runs FIRST, so the caller gets reasons without a database round trip; the RPC
 * is the single statement that owns `is_active`/`status`/`catalog_visible`.
 */
/**
 * Spec 019 T106 — run the publish side effects without ever failing the publish.
 *
 * A dynamic import keeps the effects module (SEO, article template, notify) out
 * of the critical path, and ANY failure is audited and swallowed: a broken
 * article must never roll back a product that is already live.
 */
async function runPublishEffects(
  fn: "onProductPublished" | "onProductUnpublished",
  productId: string,
  actor: string | null,
): Promise<void> {
  try {
    const mod = await import("@/lib/store/publish-effects.server");
    await mod[fn](productId, { userId: actor });
  } catch (e) {
    try {
      await supabaseAdmin.from("store_audit_log").insert({
        actor,
        action: "store.publish_effects_failed",
        entity: "products",
        entity_id: productId,
        after: { step: fn, error: (e as Error)?.message ?? "unknown_error" },
      });
    } catch {
      // Auditing must never throw either.
    }
  }
}

export async function publishProduct(
  input: { productId: string },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const product = await readProductForReadiness(input.productId);
  const readiness = evaluatePublishReadiness(product);
  if (!readiness.ok) throw new PublishNotReadyError(readiness.reasons);

  const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc(
    "publish_product_atomic" as any,
    { _product_id: input.productId, _actor: ctx.userId },
  );
  if (rpcError) throw new Error(rpcError.message);
  if (!rpcResult?.ok) {
    const reasons = Array.isArray(rpcResult?.reasons) ? rpcResult.reasons : ["product_not_found"];
    throw new PublishNotReadyError(reasons);
  }

  const { data: row, error } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", input.productId)
    .single();
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_publish", input.productId, null, row);
  // Best-effort: SEO, the linked article and the one-time launch announcement.
  await runPublishEffects("onProductPublished", input.productId, ctx.userId ?? null);
  return row;
}

/**
 * 021 T040 / FR-023 — a schedule instant that is already due must pass the same readiness gate as a manual
 * publish. A product that is not ready cannot be written with a due publish_at.
 */
export async function assertDuePublishReady(productId: string, ctx: ProductAuthorityContext): Promise<void> {
  await assertStaff(ctx);
  const product = await readProductForReadiness(productId);
  const readiness = evaluatePublishReadiness(product);
  if (!readiness.ok) throw new PublishNotReadyError(readiness.reasons);
}

/** Unpublish: clear all three visibility flags atomically via the RPC. */
export async function unpublishProduct(
  input: { productId: string },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { data: before } = await supabaseAdmin
    .from("products")
    .select("id, is_active, status, catalog_visible")
    .eq("id", input.productId)
    .maybeSingle();

  const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc(
    "unpublish_product_atomic" as any,
    { _product_id: input.productId, _actor: ctx.userId },
  );
  if (rpcError) throw new Error(rpcError.message);
  if (!rpcResult?.ok) throw new Error("Product not found");

  const { data: row, error } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", input.productId)
    .single();
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_unpublish", input.productId, before, row);
  // Inverse: draft the auto article and stop promotion.
  await runPublishEffects("onProductUnpublished", input.productId, ctx.userId ?? null);
  return row;
}

/**
 * Spec 019 T104 — publish a `scheduled` product whose time has come.
 *
 * Called by the cron hook `/api/public/hooks/publish-due-products`, which has no
 * authenticated user, so this deliberately does NOT call `assertStaff`. It runs
 * the SAME readiness gate as the manual path (`evaluatePublishReadiness`) and the
 * SAME atomic RPC (`publish_product_atomic`). A product that is not ready stays
 * `scheduled`; the blocked reason is audited at most once per product per 24h so
 * a 5-minute cron does not flood the log. Lane P2 adds the publish-effects call
 * here (T106) so manual and scheduled publish get identical effects.
 */
/**
 * 021 G1 — restore an archived product to a hidden, inactive draft through the same staff
 * check and audit as unpublish. Restore is not publish: catalogue visibility stays off. A slug
 * that another product now owns is suffixed and reported, so the restore never fails on the
 * unique slug. Returns the row and the suffix that was applied, if any.
 */
export async function restoreProductVisibility(
  input: { productId: string },
  ctx: ProductAuthorityContext,
): Promise<{ row: Record<string, any>; slugSuffixed: string | null }> {
  await assertStaff(ctx);
  const { data: before, error: beforeErr } = await supabaseAdmin
    .from("products")
    .select("id, slug, status, is_active, catalog_visible")
    .eq("id", input.productId)
    .maybeSingle();
  if (beforeErr) throw new Error(beforeErr.message);
  if (!before) throw new Error("Product not found");
  if (before.status !== "archived") throw new Error("not_archived");

  let slugSuffixed: string | null = null;
  let { data: row, error } = await supabaseAdmin
    .from("products")
    .update(restorePatch())
    .eq("id", input.productId)
    .select("*")
    .single();
  if (error && /duplicate key|unique/i.test(error.message)) {
    slugSuffixed = `${before.slug}-${input.productId.slice(0, 6)}`;
    ({ data: row, error } = await supabaseAdmin
      .from("products")
      .update({ ...restorePatch(), slug: slugSuffixed })
      .eq("id", input.productId)
      .select("*")
      .single());
  }
  if (error) throw new Error(error.message);
  await auditProductMutation(ctx, "store.product_restore", input.productId, before, row);
  return { row: row as Record<string, any>, slugSuffixed };
}

export const SCHEDULED_PUBLISH_BLOCKED_ACTION = "store.scheduled_publish_blocked";
const SCHEDULED_PUBLISH_BLOCKED_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Pure: is a blocked-publish audit due (none in the last 24h)? */
export function isScheduledPublishBlockedAuditDue(
  lastBlockedAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastBlockedAt) return true;
  const last = Date.parse(lastBlockedAt);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= SCHEDULED_PUBLISH_BLOCKED_WINDOW_MS;
}

export type ScheduledPublishResult =
  | { ok: true; productId: string }
  | { ok: false; productId: string; reasons: string[]; audited: boolean };

export async function publishScheduledProduct(productId: string): Promise<ScheduledPublishResult> {
  const product = await readProductForReadiness(productId);
  const readiness = evaluatePublishReadiness(product);

  if (!readiness.ok) {
    // Throttle: at most one blocked-audit row per product per 24 hours.
    const { data: recent, error: readError } = await supabaseAdmin
      .from("store_audit_log")
      .select("created_at")
      .eq("action", SCHEDULED_PUBLISH_BLOCKED_ACTION)
      .eq("entity_id", productId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    const due = isScheduledPublishBlockedAuditDue((recent as { created_at?: string } | null)?.created_at ?? null);
    if (due) {
      const { error: auditError } = await supabaseAdmin.from("store_audit_log").insert({
        actor: null,
        action: SCHEDULED_PUBLISH_BLOCKED_ACTION,
        entity: "products",
        entity_id: productId,
        after: { reasons: readiness.reasons, at: new Date().toISOString() },
      });
      if (auditError) throw new Error(auditError.message);
    }
    return { ok: false, productId, reasons: readiness.reasons, audited: due };
  }

  const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc(
    "publish_product_atomic" as any,
    { _product_id: productId, _actor: null },
  );
  if (rpcError) throw new Error(rpcError.message);
  if (!rpcResult?.ok) {
    const reasons = Array.isArray(rpcResult?.reasons) ? rpcResult.reasons : ["product_not_found"];
    return { ok: false, productId, reasons, audited: false };
  }

  // Cron has no user: the audit actor is NULL (store_audit_log.actor is nullable).
  const { error: auditError } = await supabaseAdmin.from("store_audit_log").insert({
    actor: null,
    action: "store.product_publish",
    entity: "products",
    entity_id: productId,
    after: { via: "cron", scheduled: true, at: new Date().toISOString() },
  });
  if (auditError) throw new Error(auditError.message);
  // Manual and scheduled publish must produce identical effects (T106).
  await runPublishEffects("onProductPublished", productId, null);
  return { ok: true, productId };
}
