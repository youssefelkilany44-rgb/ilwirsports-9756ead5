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
import type { PublicationRailProof } from "./product-rail-management.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  issueConfirmToken,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "@/lib/mcp/tools/_confirm-token";
import { mutationKey, canonicalJson } from "@/lib/store/mutation-protocol.server";
import { normalizeVariantInput, type VariantInput } from "@/lib/store-variant-input";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  evaluatePublishReadiness,
  validateProductCatalogTruth,
  type ProductCatalogTruth,
} from "@/lib/store-product-truth";
import { refuseKindChangeIfOrdered, restorePatch } from "@/lib/product-lifecycle";
import { CAPABILITY_FIELDS, capabilityConflicts } from "@/lib/store-capability-truth";
import { SKU_CONFLICT_MESSAGE, isSkuConflictError, normalizeSku } from "@/lib/store-product-editor";
import { logAdminMutation } from "@/lib/mcp/tools/_admin-audit";
import * as staffGuard from "@/lib/staff-guard.server";
import { isInternalQaCatalogDraft } from "@/lib/store/catalog-draft-classification";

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
  "payment_rails",
] as const;

export class StaffAccessError extends Error {
  status = 403;
  code = "STAFF_REQUIRED";
  constructor() {
    super("Staff access required");
    this.name = "StaffAccessError";
  }
}

/** Reuse the store's established QA provenance classifier; never drift between admin and publication. */
export const isPrivateQaFixture = isInternalQaCatalogDraft;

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
  tool:
    | "store_update_product_draft"
    | "store_update_live_product"
    | "store_manage_product_media"
    | "store_set_product_active";
  patch: Record<string, unknown>;
  visibilityMode?: VisibilityMode;
};

type MutationPreview = {
  mode: "preview";
  diff: Record<string, { before: unknown; after: unknown }>;
  diffHash: string;
};

function productMutationHash(
  input: StoreMutationInput,
  ctx: ProductAuthorityContext,
  before: Record<string, unknown>,
) {
  return createHash("sha256")
    .update(
      canonicalJson({
        actor: ctx.userId,
        product: input.productId,
        tool: input.tool,
        before,
        patch: input.patch,
        ...(input.visibilityMode ? { visibilityMode: input.visibilityMode } : {}),
      }),
    )
    .digest("hex");
}

async function readMutation(input: StoreMutationInput, ctx: ProductAuthorityContext) {
  await assertStaff(ctx);
  for (const key of Object.keys(input.patch)) {
    if (
      (PROTECTED_KEYS as readonly string[]).includes(key) ||
      ((VISIBILITY_KEYS as readonly string[]).includes(key) &&
        input.tool !== "store_set_product_active")
    ) {
      throw new Error("protected_field");
    }
  }
  const { data, error } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", input.productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("not_found");
  const before = data as unknown as Record<string, unknown>;
  if (input.tool === "store_set_product_active") {
    const mode = input.visibilityMode;
    if (!mode) throw new Error("visibility_intent_required");
    const expected: Record<string, unknown> = {
      is_active: false,
      status: mode === "archive" ? "archived" : "draft",
      catalog_visible: false,
    };
    if (mode === "restore" && "slug" in input.patch)
      expected.slug = String(before.slug) + "-" + input.productId.slice(0, 6);
    if (canonicalJson(input.patch) !== canonicalJson(expected))
      throw new Error("invalid_visibility_intent");
    if (mode === "restore" && before.status !== "archived") throw new Error("not_archived");
    if (mode === "unpublish" && (before.status === "archived" || before.archived_at != null))
      throw new Error("restore_required");
  } else if (input.visibilityMode) throw new Error("invalid_visibility_intent");
  // 021 T040: a patch that touches a capability field is checked against the merged row before it can be previewed
  // or confirmed. A live product may not be left with a paid line priced at zero.
  if (
    Object.keys(input.patch).some((key) =>
      (CAPABILITY_FIELDS as readonly string[]).includes(key),
    ) &&
    capabilityConflicts({ ...before, ...input.patch }).length > 0
  ) {
    throw new Error("capability_conflict");
  }
  const diff = Object.fromEntries(
    Object.entries(input.patch)
      .filter(([key, value]) => canonicalJson(before[key]) !== canonicalJson(value))
      .map(([key, value]) => [key, { before: before[key] ?? null, after: value }]),
  );
  const diffHash = productMutationHash(input, ctx, before);
  return { before, diff, diffHash };
}

/** Authorized disclosure only; preview never invokes a write or grants a capability. */
export async function previewMutation(
  input: StoreMutationInput,
  ctx: ProductAuthorityContext,
): Promise<MutationPreview> {
  const { diff, diffHash } = await readMutation(input, ctx);
  return { mode: "preview", diff, diffHash };
}

/** Current authority + optimistic snapshot, followed by one database-owned mutation/audit transaction. */
export async function confirmMutation(
  input: StoreMutationInput & { diffHash: string; stamp?: Record<string, unknown> },
  ctx: ProductAuthorityContext,
) {
  if (input.tool === "store_set_product_active" && input.visibilityMode === "restore") {
    if (canonicalJson(input.stamp) !== canonicalJson({ archived_at: null }))
      throw new Error("invalid_visibility_intent");
  } else if (input.stamp !== undefined) throw new Error("invalid_visibility_intent");
  const current = await readMutation(input, ctx);
  const key = mutationKey(input.tool, input.productId, input.diffHash);
  if (current.diffHash !== input.diffHash) {
    // A successful retry has a different current row: consult durable operation identity
    // before declaring stale, but never before rechecking this caller's current role.
    const { data: prior, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("*")
      .eq("idempotency_key" as never, key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      prior &&
      prior.actor === ctx.userId &&
      prior.entity_id === input.productId &&
      prior.entity === "products" &&
      prior.action === `mcp.${input.tool}`
    ) {
      const original = prior.before;
      const stored = (prior as typeof prior & { omni_product_request?: unknown })
        .omni_product_request;
      const expected = { ...input.patch, ...(input.stamp ?? {}) };
      let normalized = stored;
      if (
        input.tool === "store_set_product_active" &&
        input.patch.status === "archived" &&
        stored &&
        typeof stored === "object" &&
        !Array.isArray(stored) &&
        "archived_at" in stored
      ) {
        const archivedAt = (stored as Record<string, unknown>).archived_at;
        const committedAt = (prior.after as Record<string, unknown> | null)?.archived_at;
        if (
          typeof archivedAt !== "string" ||
          typeof committedAt !== "string" ||
          !Number.isFinite(Date.parse(archivedAt)) ||
          Date.parse(archivedAt) !== Date.parse(committedAt)
        )
          throw new Error("idempotency_conflict");
        const { archived_at: ignored, ...intent } = stored as Record<string, unknown>;
        normalized = intent;
      }
      if (
        !original ||
        typeof original !== "object" ||
        Array.isArray(original) ||
        !normalized ||
        canonicalJson(normalized) !== canonicalJson(expected) ||
        productMutationHash(input, ctx, original as Record<string, unknown>) !== input.diffHash
      ) {
        throw new Error("idempotency_conflict");
      }
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: { changed: boolean; audit_id: string | null } | null;
    error: { message: string } | null;
  }>;
  const { data, error } = await rpc("confirm_store_product_mutation", {
    // Archive timestamp is generated by the database after acquiring the locks. Restore carries an explicit null stamp.
    p_product_id: input.productId,
    p_actor: ctx.userId,
    p_tool: input.tool,
    p_before: current.before,
    p_patch: { ...input.patch, ...(input.stamp ?? {}) },
    p_key: key,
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
  const { data, error } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("not_found");
  const before = data as unknown as Record<string, unknown>;
  const diffHash = createHash("sha256")
    .update(canonicalJson({ actor: ctx.userId, product: productId, tool: DELETE_TOOL, before }))
    .digest("hex");
  return { before, diffHash };
}

export async function previewDelete(productId: string, ctx: ProductAuthorityContext) {
  const { before, diffHash } = await readDelete(productId, ctx);
  const summary = {
    id: before.id ?? null,
    title: before.title ?? null,
    status: before.status ?? null,
  };
  return {
    mode: "preview" as const,
    diff: { deleted: { before: summary, after: null } } as Record<
      string,
      { before: unknown; after: unknown }
    >,
    diffHash,
  };
}

export async function confirmDelete(
  input: { productId: string; diffHash: string },
  ctx: ProductAuthorityContext,
) {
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
    const { data: prior, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("id,actor,action,entity_id")
      .eq("idempotency_key" as never, key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      prior &&
      prior.actor === ctx.userId &&
      prior.entity_id === input.productId &&
      prior.action === `mcp.${DELETE_TOOL}`
    ) {
      return {
        mode: "applied" as const,
        outcome: "deleted" as const,
        changed: false,
        audit_id: prior.id,
      };
    }
    if (!current)
      return {
        mode: "applied" as const,
        outcome: "not_found" as const,
        changed: false,
        audit_id: null,
      };
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: { outcome: string; changed: boolean; audit_id: string | null } | null;
    error: { message: string } | null;
  }>;
  const { data, error } = await rpc("confirm_store_product_delete", {
    p_product_id: input.productId,
    p_actor: ctx.userId,
    p_tool: DELETE_TOOL,
    p_before: current.before,
    p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return {
    mode: "applied" as const,
    outcome: data.outcome,
    changed: data.changed,
    audit_id: data.audit_id,
  };
}

/**
 * Outcome of the audit write for one product mutation (C2-06). The mutation has already committed when this runs,
 * so a failed audit never blocks it. It is never silent either: the caller gets `audit_failed: true` and a trace
 * id, and the server log carries the same trace id. The raw database text is logged server-side only.
 */
export type ProductAuditOutcome =
  | { audit_failed: false }
  | { audit_failed: true; trace_id: string };

/** One `store_audit_log` row per legacy mutation, reusing the existing writer. Never throws. */
export async function auditProductMutation(
  ctx: ProductAuthorityContext,
  action: string,
  targetId: string | null,
  before: unknown,
  after: unknown,
): Promise<ProductAuditOutcome> {
  try {
    await logAdminMutation(supabaseAdmin, ctx.userId, action, {
      tool: "product_authority",
      table: "products",
      rowCount: targetId ? 1 : 0,
      extra: { entity_id: targetId, before: before ?? null, after: after ?? null },
    });
    return { audit_failed: false };
  } catch (error) {
    const trace_id = randomUUID();
    console.error("[product-authority] audit_failed", {
      trace_id,
      action,
      entity_id: targetId,
      reason: error instanceof Error ? error.message : "unknown",
    });
    return { audit_failed: true, trace_id };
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
  const audit = await auditProductMutation(
    ctx,
    "store.product_draft_create",
    row?.id ?? null,
    null,
    row,
  );
  return { ...row, ...audit };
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
  const audit = await auditProductMutation(ctx, "store.product_draft_update", id, before, row);
  return { ...row, ...audit };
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

  const audit = await auditProductMutation(
    ctx,
    "store.product_variants_set",
    productId,
    before,
    rows,
  );
  return { variants: rows, ...audit };
}

/**
 * 021 T042 / FR-026 — confirmed, atomic variant replacement. Preview reads the current set and returns the
 * replacement, writing nothing. Confirm re-checks staff, refuses a changed set (stale_preview), and calls
 * confirm_store_variant_set, which validates first and applies or rolls back the whole set in one transaction.
 */
const VARIANTS_TOOL = "store_set_variants" as const;

type VariantsRequest = { productId: string; variants: VariantInput[]; clear: boolean };

/**
 * D3-F3 — an OMITTED `package_id` means "leave this variant where it is".
 *
 * The confirm RPC reads `nullif(item->>'package_id', '')::uuid`, and `->>` on a
 * key that is not there yields NULL — indistinguishable from an explicit
 * `null`. `normalizeVariantInput` folds `undefined` to `null` as well, so by
 * the time the payload reaches SQL a caller who simply forgot the field has
 * unlinked every variant in the set. Phase D caught a 30-row diff hiding
 * exactly that.
 *
 * `confirmVariants` already holds `before` (it is read for the stale-preview
 * check), so the omission can be resolved against the set the preview saw.
 * "Unchanged" then travels as an explicit value, and only an explicit `null`
 * can still unlink. Applied to the hash and to the payload alike, or confirm
 * would compute a different diff hash than preview and refuse its own preview.
 */
export function resolveVariantPackageIds(
  variants: VariantInput[],
  before: Record<string, unknown>[],
): VariantInput[] {
  if (variants.length === 0) return variants;
  const currentById = new Map<string, string | null>(
    before.map((row) => [row.id as string, (row.package_id ?? null) as string | null]),
  );
  return variants.map((variant) => {
    // Supplied, even as an explicit null — the caller meant it.
    if (variant.package_id !== undefined) return variant;
    // A variant with no id is new; there is nothing to preserve.
    if (!variant.id) return variant;
    const current = currentById.get(variant.id);
    // An id the set does not contain: leave it for the RPC to refuse as
    // not_owned rather than inventing a package for it.
    if (current === undefined) return variant;
    return { ...variant, package_id: current };
  });
}

async function readVariantSet(
  productId: string,
  ctx: ProductAuthorityContext,
): Promise<Record<string, unknown>[]> {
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

function variantSetHash(
  ctx: ProductAuthorityContext,
  request: VariantsRequest,
  before: Record<string, unknown>[],
) {
  // D3-F3: hash the RESOLVED set, so an omitted package_id hashes the same as
  // the explicit current value it resolves to. Preview and confirm both call
  // this with the same `before`, so they agree.
  return createHash("sha256")
    .update(
      canonicalJson({
        actor: ctx.userId,
        product: request.productId,
        tool: VARIANTS_TOOL,
        before,
        variants: normalizeVariantInput(resolveVariantPackageIds(request.variants, before)),
        clear: request.clear,
      }),
    )
    .digest("hex");
}

export async function previewVariants(request: VariantsRequest, ctx: ProductAuthorityContext) {
  const before = await readVariantSet(request.productId, ctx);
  return {
    mode: "preview" as const,
    diff: {
      variants: {
        before,
        after: normalizeVariantInput(resolveVariantPackageIds(request.variants, before)),
      },
    } as Record<string, { before: unknown; after: unknown }>,
    diffHash: variantSetHash(ctx, request, before),
  };
}

export async function confirmVariants(
  request: VariantsRequest & { diffHash: string },
  ctx: ProductAuthorityContext,
) {
  const key = mutationKey(VARIANTS_TOOL, request.productId, request.diffHash);
  const before = await readVariantSet(request.productId, ctx);
  if (variantSetHash(ctx, request, before) !== request.diffHash) {
    // A successful retry has already moved the set, so consult the durable operation identity before stale.
    const { data: prior, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("*")
      .eq("idempotency_key" as never, key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      prior &&
      prior.actor === ctx.userId &&
      prior.entity_id === request.productId &&
      prior.entity === "product_variants" &&
      prior.action === `mcp.${VARIANTS_TOOL}`
    ) {
      const original = prior.before;
      const stored = (prior as typeof prior & { omni_variant_request?: unknown })
        .omni_variant_request;
      if (
        !Array.isArray(original) ||
        !original.every((row) => row && typeof row === "object" && !Array.isArray(row)) ||
        !stored ||
        canonicalJson(stored) !==
          canonicalJson({
            variants: normalizeVariantInput(
              resolveVariantPackageIds(request.variants, original as Record<string, unknown>[]),
            ),
            clear: request.clear,
          }) ||
        variantSetHash(ctx, request, original as Record<string, unknown>[]) !== request.diffHash
      ) {
        throw new Error("idempotency_conflict");
      }
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: { changed: boolean; audit_id: string | null } | null;
    error: { message: string } | null;
  }>;
  const { data, error } = await rpc("confirm_store_variant_set", {
    p_product_id: request.productId,
    p_actor: ctx.userId,
    p_tool: VARIANTS_TOOL,
    p_before: before,
    p_variants: normalizeVariantInput(resolveVariantPackageIds(request.variants, before)),
    p_clear: request.clear,
    p_key: key,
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
  const audit = await auditProductMutation(ctx, "store.product_asset_attach", productId, null, row);
  return { ...row, ...audit };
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

const PUBLISH_AUDIT_ACTION = "store.product_publish" as const;

export const PRODUCT_PUBLICATION_TOOL = "store_publish_product_with_confirmation";
const publicationReceiptSchema = z.object({
  ok: z.literal(true),
  audit_id: z.string().uuid(),
  replayed: z.boolean(),
  changed: z.boolean(),
  committed_changed: z.boolean(),
  revision: z.string().regex(/^[a-f0-9]{32}$/),
});
const publicationRefusalSchema = z.object({ ok: z.literal(false), reasons: z.array(z.string()) });
type PublicationReceipt = z.infer<typeof publicationReceiptSchema>;
export class PublicationConfirmationError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "PublicationConfirmationError";
  }
}

function publicationFingerprint(productId: string, proof: PublicationRailProof) {
  return createHash("sha256")
    .update(
      canonicalJson({
        intent: "publish_product",
        product_id: productId,
        product_revision: proof.revision,
        publication_revision: proof.publication_revision,
        configuration_revision: proof.configuration_revision,
        effective: proof.effective,
      }),
    )
    .digest("hex");
}
async function publicationState(productId: string) {
  try {
    const { readPublicationState } = await import("./product-rail-management.server");
    return await readPublicationState(productId);
  } catch {
    throw new PublishNotReadyError(["publication_state_unavailable"]);
  }
}
function publicationBlockers(product: ProductCatalogTruth, proof: PublicationRailProof): string[] {
  return [
    ...new Set([
      ...(isPrivateQaFixture(product) ? ["qa_fixture_private"] : []),
      ...validateProductCatalogTruth(product).errors,
      ...(product.video_url && !product.video_poster_url ? ["missing_video_poster"] : []),
      ...evaluatePublishReadiness(product).reasons,
      ...proof.blockers,
    ]),
  ];
}

/** All manual surfaces preview persisted product/media/payment state here. */
export async function previewProductPublication(
  input: { productId: string },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { product, proof } = await publicationState(input.productId);
  const reasons = publicationBlockers(product, proof);
  return {
    product_id: input.productId,
    title: product.title ?? null,
    publishable: reasons.length === 0,
    reasons,
    publication_revision: proof.publication_revision,
    configuration_revision: proof.configuration_revision,
    effective_payment_rails: proof.effective,
    payment_rail_diagnostics: proof.rails,
    ...(reasons.length === 0
      ? {
          confirm_token: issueConfirmToken({
            actorId: ctx.userId,
            tool: PRODUCT_PUBLICATION_TOOL,
            target: input.productId,
            fingerprint: publicationFingerprint(input.productId, proof),
          }),
        }
      : {}),
    next_action: reasons.length
      ? "Fix every reason, then request a fresh preview."
      : "Approve this exact publication, then confirm with the returned token.",
  };
}

/** A durable commit and current readback are separate facts. */
async function publicationReadback(productId: string, receipt: PublicationReceipt) {
  let product: Record<string, unknown> = { id: productId };
  let read_back: "verified" | "superseded" | "unavailable" = "unavailable";
  let published: boolean | null = null;
  try {
    const { readPublicationSnapshot } = await import("./product-rail-management.server");
    const current = await readPublicationSnapshot(productId);
    product = current.product;
    published =
      product.is_active === true &&
      product.catalog_visible === true &&
      product.status === "published";
    read_back =
      current.publication_revision === receipt.revision && published ? "verified" : "superseded";
  } catch {
    console.warn("[product-authority] publication receipt committed; readback unavailable", {
      productId,
      audit_id: receipt.audit_id,
    });
  }
  return {
    ...product,
    id: productId,
    published,
    committed_published: true as const,
    changed: receipt.changed,
    committed_changed: receipt.committed_changed,
    replayed: receipt.replayed,
    audit_id: receipt.audit_id,
    audit_failed: false as const,
    read_back,
  };
}

async function priorPublicationReceipt(
  productId: string,
  actor: string,
  key: string,
  confirmation: { nonce: string; tool: string; fingerprint: string; expires_at: number },
) {
  const { data, error } = await supabaseAdmin
    .from("store_audit_log")
    .select("id,actor,action,entity,entity_id,omni_product_request")
    .eq("idempotency_key" as never, key)
    .maybeSingle();
  if (error) throw new PublicationConfirmationError("publication_receipt_unavailable");
  if (!data) return null;
  const prior = data as unknown as Record<string, unknown>;
  const record = prior.omni_product_request as {
    request?: Record<string, unknown>;
    after_revision?: unknown;
    changed?: unknown;
  } | null;
  if (
    prior.actor !== actor ||
    prior.entity_id !== productId ||
    prior.entity !== "products" ||
    prior.action !== PUBLISH_AUDIT_ACTION ||
    record?.request?.version !== 1 ||
    record.request.intent !== "publish_product" ||
    canonicalJson(record.request.confirmation) !== canonicalJson(confirmation)
  ) {
    throw new PublicationConfirmationError("operation_key_conflict");
  }
  const result = publicationReceiptSchema.safeParse({
    ok: true,
    audit_id: prior.id,
    replayed: true,
    changed: false,
    committed_changed: record.changed,
    revision: record.after_revision,
  });
  if (!result.success) throw new PublicationConfirmationError("publication_receipt_invalid");
  return result.data;
}

/** Verify signed intent before reads; consume nonce and record receipt inside the existing SQL transaction. */
export async function publishProduct(
  input: {
    productId: string;
    confirmToken?: string;
    idempotencyKey?: string;
    expectedRailProof?: PublicationRailProof;
  },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  // idempotencyKey retains the existing MCP caller name, but must be the signed token.
  const token = input.confirmToken ?? input.idempotencyKey;
  if (!token) throw new PublicationConfirmationError("publication_confirmation_required");
  const envelope = verifyConfirmTokenEnvelope({
    token,
    actorId: ctx.userId,
    tool: PRODUCT_PUBLICATION_TOOL,
    target: input.productId,
  });
  if (!envelope.ok) throw new PublicationConfirmationError(envelope.code);
  const confirmation = {
    nonce: envelope.nonce,
    tool: PRODUCT_PUBLICATION_TOOL,
    fingerprint: envelope.fingerprint,
    expires_at: Number(token.split(".")[2]),
  };
  const key = mutationKey(PUBLISH_AUDIT_ACTION, input.productId, token);
  // Expired tokens can read their own committed receipt, never authorize new work.
  const prior = await priorPublicationReceipt(input.productId, ctx.userId, key, confirmation);
  if (prior) return publicationReadback(input.productId, prior);
  if (envelope.expired) throw new PublicationConfirmationError("confirm_token_expired");
  const { product, proof } = await publicationState(input.productId);
  const verified = verifyConfirmToken({
    token,
    actorId: ctx.userId,
    tool: PRODUCT_PUBLICATION_TOOL,
    target: input.productId,
    fingerprint: publicationFingerprint(input.productId, proof),
  });
  if (!verified.ok) throw new PublicationConfirmationError(verified.code);
  const reasons = publicationBlockers(product, proof);
  if (reasons.length) throw new PublishNotReadyError(reasons);
  if (input.expectedRailProof && canonicalJson(input.expectedRailProof) !== canonicalJson(proof))
    throw new PublishNotReadyError(["publication_preview_stale"]);
  const { data, error } = await supabaseAdmin.rpc(
    "publish_product_atomic" as never,
    {
      _product_id: input.productId,
      _actor: ctx.userId,
      _product_revision: proof.revision,
      _configuration_revision: proof.configuration_revision,
      _publication_revision: proof.publication_revision,
      _effective: proof.effective,
      _operation_key: key,
      _confirmation: confirmation,
    } as never,
  );
  if (error) {
    if (error.message?.includes("PRODUCT_STAFF_REQUIRED")) throw new StaffAccessError();
    if (error.message?.includes("confirm_token_expired"))
      throw new PublicationConfirmationError("confirm_token_expired");
    if (error.message?.includes("confirm_token_used"))
      throw new PublicationConfirmationError("confirm_token_used");
    if (error.code === "55P03") throw new PublicationConfirmationError("publication_busy");
    throw new PublicationConfirmationError("publication_result_unavailable");
  }
  const refused = publicationRefusalSchema.safeParse(data);
  if (refused.success) throw new PublishNotReadyError(refused.data.reasons);
  const parsed = publicationReceiptSchema.safeParse(data);
  if (!parsed.success) throw new PublicationConfirmationError("publication_result_invalid");
  // Verify the committed snapshot before legacy SEO effects update product metadata.
  const readback = await publicationReadback(input.productId, parsed.data);
  // Canonical DB events already commit with the product; legacy effects run only for a new change.
  if (parsed.data.changed && !parsed.data.replayed)
    await runPublishEffects("onProductPublished", input.productId, ctx.userId);
  return readback;
}

/** A due schedule uses the same current catalog, media and payment authority. */
export async function assertDuePublishReady(
  productId: string,
  ctx: ProductAuthorityContext,
): Promise<void> {
  await assertStaff(ctx);
  const { product, proof } = await publicationState(productId);
  const reasons = publicationBlockers(product, proof);
  if (reasons.length) throw new PublishNotReadyError(reasons);
}

/**
 * The one owner of the unpublish side effects (T106). Every unpublish path calls this, so the effect runs once per
 * unpublish and the rule is not copied.
 */
async function applyUnpublishEffects(productId: string, actor: string | null): Promise<void> {
  await runPublishEffects("onProductUnpublished", productId, actor);
}

/** Unpublish: clear all three visibility flags atomically via the RPC. */
export async function unpublishProduct(input: { productId: string }, ctx: ProductAuthorityContext) {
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
  const audit = await auditProductMutation(
    ctx,
    "store.product_unpublish",
    input.productId,
    before,
    row,
  );
  // Inverse: draft the auto article and stop promotion.
  await applyUnpublishEffects(input.productId, ctx.userId ?? null);
  return { ...row, ...audit };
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
 * 021 converge T067 — restore, archive and unpublish on the preview/confirm protocol. The diff covers the three
 * visibility fields and, for a restore that collides, the suffixed slug. Archive timestamp is assigned by the
 * locked database mutation; restore carries a null stamp. Neither is caller-controlled.
 * Confirm runs confirm_store_product_mutation, so the change and its single audit row share one transaction.
 */
export type VisibilityMode = "unpublish" | "archive" | "restore";
const VISIBILITY_TOOL = "store_set_product_active" as const;

async function visibilityPlan(productId: string, mode: VisibilityMode, enforceArchived: boolean) {
  const { data: before, error } = await supabaseAdmin
    .from("products")
    .select("id, slug, status")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!before) throw new Error("not_found");
  if (mode === "archive") {
    return {
      patch: { is_active: false, status: "archived", catalog_visible: false } as Record<
        string,
        unknown
      >,
      stamp: undefined as Record<string, unknown> | undefined,
      slugSuffixed: null as string | null,
    };
  }
  if (mode === "unpublish") {
    if (before.status === "archived") throw new Error("restore_required");
    return {
      patch: { is_active: false, status: "draft", catalog_visible: false } as Record<
        string,
        unknown
      >,
      stamp: undefined as Record<string, unknown> | undefined,
      slugSuffixed: null as string | null,
    };
  }
  // Only the preview refuses a non-archived product. A confirm must still reach the hash check, so a retry after
  // the first success replays through the durable audit row instead of failing on the new state.
  if (enforceArchived && before.status !== "archived") throw new Error("not_archived");
  const { data: clash, error: clashError } = await supabaseAdmin
    .from("products")
    .select("id")
    .eq("slug", before.slug)
    .neq("id", productId)
    .limit(1)
    .maybeSingle();
  if (clashError) throw new Error(clashError.message);
  const slugSuffixed = clash ? `${before.slug}-${productId.slice(0, 6)}` : null;
  const restore = restorePatch();
  return {
    patch: {
      is_active: restore.is_active,
      status: restore.status,
      catalog_visible: restore.catalog_visible,
      ...(slugSuffixed ? { slug: slugSuffixed } : {}),
    } as Record<string, unknown>,
    stamp: { archived_at: restore.archived_at } as Record<string, unknown>,
    slugSuffixed,
  };
}

export async function previewVisibilityChange(
  input: { productId: string; mode: VisibilityMode },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const plan = await visibilityPlan(input.productId, input.mode, true);
  const preview = await previewMutation(
    {
      productId: input.productId,
      tool: VISIBILITY_TOOL,
      patch: plan.patch,
      visibilityMode: input.mode,
    },
    ctx,
  );
  return { ...preview, slugSuffixed: plan.slugSuffixed };
}

/** Reconstruct a previously confirmed visibility intent from the original
 * durable receipt, not today's slug collisions or visibility. */
async function readVisibilityReceipt(
  input: { productId: string; mode: VisibilityMode; diffHash: string },
  ctx: ProductAuthorityContext,
) {
  const key = mutationKey(VISIBILITY_TOOL, input.productId, input.diffHash);
  const { data: prior, error } = await supabaseAdmin
    .from("store_audit_log")
    .select("*")
    .eq("idempotency_key" as never, key)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!prior) return null;
  const stored = (prior as typeof prior & { omni_product_request?: unknown }).omni_product_request;
  if (
    prior.actor !== ctx.userId ||
    prior.entity_id !== input.productId ||
    prior.entity !== "products" ||
    prior.action !== "mcp." + VISIBILITY_TOOL ||
    !stored ||
    typeof stored !== "object" ||
    Array.isArray(stored) ||
    !prior.before ||
    typeof prior.before !== "object" ||
    Array.isArray(prior.before)
  )
    throw new Error("idempotency_conflict");
  const before = prior.before as Record<string, unknown>;
  const raw = stored as Record<string, unknown>;
  const patch: Record<string, unknown> = {
    is_active: false,
    status: input.mode === "archive" ? "archived" : "draft",
    catalog_visible: false,
  };
  let slugSuffixed: string | null = null;
  let expected = { ...patch };
  if (input.mode === "unpublish" && (before.status === "archived" || before.archived_at != null))
    throw new Error("idempotency_conflict");
  if (input.mode === "restore") {
    if (before.status !== "archived") throw new Error("idempotency_conflict");
    if ("slug" in raw) {
      if (
        typeof before.slug !== "string" ||
        raw.slug !== before.slug + "-" + input.productId.slice(0, 6)
      )
        throw new Error("idempotency_conflict");
      slugSuffixed = raw.slug as string;
      patch.slug = slugSuffixed;
    }
    expected = { ...patch, archived_at: null };
  } else if (input.mode === "archive" && "archived_at" in raw) {
    const committed = (prior.after as Record<string, unknown> | null)?.archived_at;
    if (
      typeof raw.archived_at !== "string" ||
      typeof committed !== "string" ||
      !Number.isFinite(Date.parse(raw.archived_at)) ||
      Date.parse(raw.archived_at) !== Date.parse(committed)
    )
      throw new Error("idempotency_conflict");
    expected.archived_at = raw.archived_at;
  }
  if (input.mode === "archive") {
    const after = prior.after as Record<string, unknown> | null;
    if (
      after?.status !== "archived" ||
      after?.is_active !== false ||
      after?.catalog_visible !== false ||
      typeof after.archived_at !== "string" ||
      !Number.isFinite(Date.parse(after.archived_at))
    )
      throw new Error("idempotency_conflict");
  }
  const legacyHash = productMutationHash(
    { productId: input.productId, tool: VISIBILITY_TOOL, patch },
    ctx,
    before,
  );
  const exactHash = productMutationHash(
    { productId: input.productId, tool: VISIBILITY_TOOL, patch, visibilityMode: input.mode },
    ctx,
    before,
  );
  // The old hash is accepted only for an already committed, exact receipt.
  if (
    canonicalJson(raw) !== canonicalJson(expected) ||
    (exactHash !== input.diffHash && legacyHash !== input.diffHash)
  )
    throw new Error("idempotency_conflict");
  return { result: { mode: "applied" as const, changed: false, audit_id: prior.id }, slugSuffixed };
}

export async function confirmVisibilityChange(
  input: { productId: string; mode: VisibilityMode; diffHash: string },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  let receipt: {
    result: { mode: "applied"; changed: boolean; audit_id: string | null };
    slugSuffixed: string | null;
  } | null = await readVisibilityReceipt(input, ctx);
  if (!receipt) {
    try {
      const plan = await visibilityPlan(input.productId, input.mode, true);
      const result = await confirmMutation(
        {
          productId: input.productId,
          tool: VISIBILITY_TOOL,
          patch: plan.patch,
          stamp: plan.stamp,
          visibilityMode: input.mode,
          diffHash: input.diffHash,
        },
        ctx,
      );
      receipt = { result, slugSuffixed: plan.slugSuffixed };
    } catch (error) {
      // A first request may commit while the retry is recomputing its plan.
      // Re-read only the exact bound receipt. Never issue another write here.
      if (
        !(error instanceof Error) ||
        !["stale_preview", "idempotency_conflict", "not_archived", "restore_required"].includes(
          error.message,
        )
      )
        throw error;
      receipt = await readVisibilityReceipt(input, ctx);
      if (!receipt) throw error;
    }
  }
  const { result, slugSuffixed } = receipt;
  if (result.changed && (input.mode === "unpublish" || input.mode === "archive")) {
    await applyUnpublishEffects(input.productId, ctx.userId ?? null);
  }
  const { data: row, error } = await supabaseAdmin
    .from("products")
    .select("id, is_active, status, catalog_visible, slug, archived_at")
    .eq("id", input.productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return { ...result, row: row as Record<string, unknown> | null, slugSuffixed };
}

/**
 * 021 converge T068 — the photo-row actions on the preview/confirm protocol. Confirm runs
 * confirm_store_product_images, which writes the change and its single audit row in one transaction. Preview reads
 * and validates only. Confirm verifies the diff hash BEFORE the optional materialize step (the storage re-host), so a
 * refused confirm stores no file.
 */
export type ProductImageAction = "add" | "remove" | "set_alt" | "reorder" | "make_primary";
const IMAGES_TOOL = "store_manage_product_media" as const;
type ProductImageRow = { id: string; url: string; alt: string | null; position: number };

async function readImageState(productId: string) {
  const { data: product, error: productError } = await supabaseAdmin
    .from("products")
    .select("id, title, is_active")
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error(productError.message);
  if (!product) throw new Error("not_found");
  const { data, error } = await supabaseAdmin
    .from("product_images")
    .select("id, url, alt, position")
    .eq("product_id", productId)
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  return {
    product: product as { id: string; title: string; is_active: boolean | null },
    images: (data ?? []) as ProductImageRow[],
  };
}

/** Validates the request against the current photos and returns the canonical change the hash binds. */
function resolveImageChange(
  action: ProductImageAction,
  change: Record<string, unknown>,
  product: { title: string; is_active: boolean | null },
  images: ProductImageRow[],
): Record<string, unknown> {
  const ids = new Set(images.map((image) => image.id));
  const knownImageId = () => {
    const id = change.image_id;
    if (typeof id !== "string" || !ids.has(id)) throw new Error("not_found");
    return id;
  };
  if (action === "add") {
    if (typeof change.image_url !== "string" || change.image_url.length === 0)
      throw new Error("missing_image_url");
    const alt =
      typeof change.alt === "string" && change.alt.trim()
        ? change.alt.trim().slice(0, 200)
        : `${product.title} — photo ${images.length + 1}`.slice(0, 200);
    return { image_url: change.image_url, alt };
  }
  if (action === "remove") {
    const image_id = knownImageId();
    // A live product never loses its last photo (catalog truth), decided on the same snapshot the hash binds.
    if (product.is_active && images.length <= 1) throw new Error("last_live_image");
    return { image_id };
  }
  if (action === "set_alt") {
    const image_id = knownImageId();
    if (typeof change.alt !== "string" || !change.alt) throw new Error("missing_fields");
    return { image_id, alt: change.alt };
  }
  if (action === "make_primary") return { image_id: knownImageId() };
  // reorder: the order must list every current photo exactly once.
  const order = change.order;
  if (
    !Array.isArray(order) ||
    order.length !== images.length ||
    new Set(order).size !== images.length ||
    !order.every((id) => typeof id === "string" && ids.has(id))
  ) {
    throw new Error("bad_order");
  }
  return { order };
}

function imageDiffHash(
  userId: string,
  productId: string,
  action: ProductImageAction,
  images: ProductImageRow[],
  change: Record<string, unknown>,
) {
  return createHash("sha256")
    .update(
      canonicalJson({
        actor: userId,
        product: productId,
        tool: IMAGES_TOOL,
        action,
        before: images,
        change,
      }),
    )
    .digest("hex");
}

export async function previewProductImages(
  input: { productId: string; action: ProductImageAction; change: Record<string, unknown> },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { product, images } = await readImageState(input.productId);
  const change = resolveImageChange(input.action, input.change, product, images);
  const diffHash = imageDiffHash(ctx.userId, input.productId, input.action, images, change);
  return {
    mode: "preview" as const,
    diff: {
      photos: {
        before: images.length,
        after: images.length + (input.action === "add" ? 1 : input.action === "remove" ? -1 : 0),
      },
      change: { before: null, after: change },
    } as Record<string, { before: unknown; after: unknown }>,
    diffHash,
  };
}

export async function confirmProductImages(
  input: {
    productId: string;
    action: ProductImageAction;
    change: Record<string, unknown>;
    diffHash: string;
    /** Runs only after the hash is verified; its fields are added to the change (the re-hosted image URL). */
    materialize?: () => Promise<Record<string, unknown>>;
  },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const { product, images } = await readImageState(input.productId);
  const change = resolveImageChange(input.action, input.change, product, images);
  const key = mutationKey(IMAGES_TOOL, input.productId, input.diffHash);
  if (imageDiffHash(ctx.userId, input.productId, input.action, images, change) !== input.diffHash) {
    // A retry after a successful confirm sees changed photos. The durable audit row is the replay truth.
    const { data: prior, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("id,actor,action,entity_id")
      .eq("idempotency_key" as never, key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      prior &&
      prior.actor === ctx.userId &&
      prior.entity_id === input.productId &&
      prior.action === `mcp.${IMAGES_TOOL}.${input.action}`
    ) {
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const extra = input.materialize ? await input.materialize() : {};
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: { changed: boolean; audit_id: string | null } | null;
    error: { message: string } | null;
  }>;
  const { data, error } = await rpc("confirm_store_product_images", {
    p_product_id: input.productId,
    p_actor: ctx.userId,
    p_action: input.action,
    p_before: images,
    p_change: { ...change, ...extra },
    p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return { mode: "applied" as const, changed: data.changed, audit_id: data.audit_id };
}

/**
 * 021 converge T044 / FR-029 — link and unlink a package on named variants. Owner decision 2026-10-19: this sets
 * product_variants.package_id. The database owns the write and its single audit row (confirm_store_variant_packages),
 * in one transaction. Preview reads and validates only.
 */
export type VariantPackageAction = "link" | "unlink";
const PACKAGES_TOOL = "store_manage_product_packages" as const;
type VariantPackageRow = { id: string; package_id: string | null };

async function readVariantPackageState(productId: string) {
  const { data: product, error: productError } = await supabaseAdmin
    .from("products")
    .select("id, requires_package")
    .eq("id", productId)
    .maybeSingle();
  if (productError) throw new Error(productError.message);
  if (!product) throw new Error("not_found");
  const { data: variants, error: variantError } = await supabaseAdmin
    .from("product_variants")
    .select("id, package_id")
    .eq("product_id", productId)
    .order("id", { ascending: true });
  if (variantError) throw new Error(variantError.message);
  const { data: packages, error: packageError } = await supabaseAdmin
    .from("product_packages")
    .select("id")
    .eq("product_id", productId);
  if (packageError) throw new Error(packageError.message);
  return {
    product: product as { id: string; requires_package: boolean | null },
    variants: (variants ?? []) as VariantPackageRow[],
    packageIds: new Set((packages ?? []).map((p: { id: string }) => p.id)),
  };
}

/** Validates the request against the product's variants and packages, and returns the canonical change the hash binds. */
function resolveVariantPackageChange(
  action: VariantPackageAction,
  change: Record<string, unknown>,
  state: Awaited<ReturnType<typeof readVariantPackageState>>,
): Record<string, unknown> {
  const variantIds = change.variant_ids;
  if (
    !Array.isArray(variantIds) ||
    variantIds.length === 0 ||
    !variantIds.every((id) => typeof id === "string")
  ) {
    throw new Error("no_variants");
  }
  const owned = new Set(state.variants.map((v) => v.id));
  if (
    !variantIds.every((id) => owned.has(id as string)) ||
    new Set(variantIds).size !== variantIds.length
  ) {
    throw new Error("not_owned");
  }
  if (action === "link") {
    const packageId = change.package_id;
    if (typeof packageId !== "string" || !state.packageIds.has(packageId))
      throw new Error("not_owned");
    return { variant_ids: [...variantIds], package_id: packageId };
  }
  // A product that requires a package keeps one on every variant, so unlink is refused there.
  if (state.product.requires_package) throw new Error("requires_package");
  return { variant_ids: [...variantIds] };
}

function variantPackageDiffHash(
  userId: string,
  productId: string,
  action: VariantPackageAction,
  variants: VariantPackageRow[],
  change: Record<string, unknown>,
) {
  return createHash("sha256")
    .update(
      canonicalJson({
        actor: userId,
        product: productId,
        tool: PACKAGES_TOOL,
        action,
        before: variants,
        change,
      }),
    )
    .digest("hex");
}

export async function previewVariantPackages(
  input: { productId: string; action: VariantPackageAction; change: Record<string, unknown> },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const state = await readVariantPackageState(input.productId);
  const change = resolveVariantPackageChange(input.action, input.change, state);
  const diffHash = variantPackageDiffHash(
    ctx.userId,
    input.productId,
    input.action,
    state.variants,
    change,
  );
  return {
    mode: "preview" as const,
    diff: {
      variants: { before: state.variants.length, after: state.variants.length },
      change: { before: null, after: change },
    } as Record<string, { before: unknown; after: unknown }>,
    diffHash,
  };
}

export async function confirmVariantPackages(
  input: {
    productId: string;
    action: VariantPackageAction;
    change: Record<string, unknown>;
    diffHash: string;
  },
  ctx: ProductAuthorityContext,
) {
  await assertStaff(ctx);
  const state = await readVariantPackageState(input.productId);
  const change = resolveVariantPackageChange(input.action, input.change, state);
  const key = mutationKey(PACKAGES_TOOL, input.productId, input.diffHash);
  if (
    variantPackageDiffHash(ctx.userId, input.productId, input.action, state.variants, change) !==
    input.diffHash
  ) {
    // A retry after a successful confirm sees the new variant state. The durable audit row is the replay truth.
    const { data: prior, error } = await supabaseAdmin
      .from("store_audit_log")
      .select("id,actor,action,entity_id")
      .eq("idempotency_key" as never, key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (
      prior &&
      prior.actor === ctx.userId &&
      prior.entity_id === input.productId &&
      prior.action === `mcp.${PACKAGES_TOOL}.${input.action}`
    ) {
      return { mode: "applied" as const, changed: false, audit_id: prior.id };
    }
    throw new Error("stale_preview");
  }
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{
    data: { changed: boolean; audit_id: string | null } | null;
    error: { message: string } | null;
  }>;
  const { data, error } = await rpc("confirm_store_variant_packages", {
    p_product_id: input.productId,
    p_actor: ctx.userId,
    p_action: input.action,
    p_before: state.variants,
    p_change: change,
    p_key: key,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("mutation_result_missing");
  return { mode: "applied" as const, changed: data.changed, audit_id: data.audit_id };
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
  const { product, proof } = await publicationState(productId);
  const blockedReasons = publicationBlockers(product, proof);
  if (blockedReasons.length > 0) {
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
    const due = isScheduledPublishBlockedAuditDue(
      (recent as { created_at?: string } | null)?.created_at ?? null,
    );
    if (due) {
      const { error: auditError } = await supabaseAdmin.from("store_audit_log").insert({
        actor: null,
        action: SCHEDULED_PUBLISH_BLOCKED_ACTION,
        entity: "products",
        entity_id: productId,
        after: { reasons: blockedReasons, at: new Date().toISOString() },
      });
      if (auditError) throw new Error(auditError.message);
    }
    return { ok: false, productId, reasons: blockedReasons, audited: due };
  }

  const { data, error } = await supabaseAdmin.rpc(
    "publish_product_atomic" as never,
    {
      _product_id: productId,
      _actor: null,
      _product_revision: proof.revision,
      _configuration_revision: proof.configuration_revision,
      _publication_revision: proof.publication_revision,
      _effective: proof.effective,
      _operation_key: mutationKey(
        "scheduled.product_publish",
        productId,
        proof.publication_revision,
      ),
      _confirmation: null,
    } as never,
  );
  if (error)
    throw new PublicationConfirmationError(
      error.code === "55P03" ? "publication_busy" : "publication_result_unavailable",
    );
  const refused = publicationRefusalSchema.safeParse(data);
  if (refused.success)
    return { ok: false, productId, reasons: refused.data.reasons, audited: false };
  const parsed = publicationReceiptSchema.safeParse(data);
  if (!parsed.success) throw new PublicationConfirmationError("publication_result_invalid");
  const readback = await publicationReadback(productId, parsed.data);
  if (parsed.data.changed && !parsed.data.replayed)
    await runPublishEffects("onProductPublished", productId, null);
  if (readback.read_back !== "verified")
    return {
      ok: false,
      productId,
      reasons: ["publication_readback_" + readback.read_back],
      audited: true,
    };
  return { ok: true, productId };
}
