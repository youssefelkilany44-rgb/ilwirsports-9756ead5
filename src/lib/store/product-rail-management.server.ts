import { createHash } from "node:crypto";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { supabaseRuntimeDb, resolvePaymentRailSettings } from "@/lib/hitpay-runtime.server";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import { issueConfirmToken, verifyConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import { z } from "zod";
import type { ProductCatalogTruth } from "@/lib/store-product-truth";
import {
  productRailViewSchema,
  productRailCommandSchema,
  productRailResultSchema,
  railFlagsSchema,
  productRailDiagnostics,
  productRailBlockers,
  ProductRailError,
  productRailFailure,
  type RailFlags,
  type ProductRailCommand,
  type ProductRailView,
} from "./product-rail-policy";
const TOOL = "admin_set_product_payment_rails";
const db = supabaseRuntimeDb();
const snapshotSchema = productRailViewSchema.omit({ rails: true });
const hash = (x: unknown) => createHash("sha256").update(canonicalJson(x)).digest("hex");
async function snapshot(id: string) {
  const r = await db.rpc("admin_product_rail_snapshot_v1", { p_product_id: id });
  if (r.error?.code === "PGRST202" || r.error?.code === "42883")
    throw new ProductRailError(
      "feature_pending_migration",
      "Product rail revision unavailable; apply the required migration first.",
    );
  if (r.error)
    throw new ProductRailError(
      "read_failed",
      "Product rail revision unavailable; retry or contact the administrator.",
    );
  if (!r.data) throw new ProductRailError("not_found", "Product not found; verify product ID.");
  return snapshotSchema.parse(r.data);
}
async function readView(id: string, saved?: RailFlags) {
  const before = await snapshot(id);
  const settings = await resolvePaymentRailSettings();
  const after = await snapshot(id);
  if (
    before.revision !== after.revision ||
    before.configuration_revision !== after.configuration_revision
  )
    throw new ProductRailError("stale_preview", "Product or payment settings changed; refresh.");
  const preferences = saved ?? before.saved;
  const enabled = {
    hitpay: settings.hitpayEnabled,
    whatsapp: settings.whatsappEnabled,
    duitnow: settings.duitnowEnabled,
  };
  const configured = {
    hitpay: settings.hitpayConfigured,
    whatsapp: settings.whatsappConfigured,
    duitnow: settings.duitnowConfigured,
  };
  return productRailViewSchema.parse({
    ...before,
    saved: preferences,
    rails: productRailDiagnostics({
      ...before,
      saved: preferences,
      enabled,
      configured,
      domainRules: settings.domainRules,
    }),
  });
}
export type PublicationRailProof = {
  revision: string;
  configuration_revision: string;
  publication_revision: string;
  effective: RailFlags;
  blockers: string[];
  rails: ProductRailView["rails"];
};
const publicationSnapshotSchema = snapshotSchema.extend({
  publication_revision: z.string().regex(/^[a-f0-9]{32}$/),
  product: z.object({ id: z.string().uuid() }).passthrough(),
});
export type PublicationProduct = ProductCatalogTruth & Record<string, unknown> & { id: string };
/** No provider lookup: also used to verify the committed product independently. */
export async function readPublicationSnapshot(id: string) {
  const result = await db.rpc("admin_product_publication_snapshot_v1", {
    p_product_id: z.string().uuid().parse(id),
  });
  if (result.error || !result.data)
    throw new Error("Publication state unavailable; reload after the required migration.");
  const parsed = publicationSnapshotSchema.parse(result.data);
  if (parsed.product_id !== id || parsed.product.id !== id)
    throw new Error("Publication state identity mismatch.");
  return { ...parsed, product: parsed.product as PublicationProduct };
}
/** One consistent snapshot supplies readiness and the exact media/source revision. */
export async function readPublicationState(
  id: string,
): Promise<{ product: PublicationProduct; proof: PublicationRailProof }> {
  const before = await readPublicationSnapshot(id);
  const product = before.product;
  const proof: PublicationRailProof = {
    revision: before.revision,
    configuration_revision: before.configuration_revision,
    publication_revision: before.publication_revision,
    effective: { hitpay: false, whatsapp: false, duitnow: false },
    blockers: [],
    rails: [],
  };
  if (product.archived_at != null || product.status === "archived" || product.draft_of != null)
    proof.blockers.push("archived_or_revision_draft");
  if (product.billing_model === "free") {
    const children = [
      ...(product.product_variants ?? []),
      ...((product.product_packages as Array<{ price_cents?: number }> | undefined) ?? []),
    ];
    if (
      product.price_cents !== 0 ||
      before.paid ||
      children.some((row) => typeof row.price_cents === "number" && row.price_cents < 0)
    )
      proof.blockers.push("free_price_not_zero");
    return { product, proof };
  }
  if (product.product_kind === "external_link") return { product, proof };
  if (!before.paid) {
    proof.blockers.push("missing_price");
    return { product, proof };
  }
  const settings = await resolvePaymentRailSettings();
  const after = await readPublicationSnapshot(id);
  if (
    before.publication_revision !== after.publication_revision ||
    before.revision !== after.revision ||
    before.configuration_revision !== after.configuration_revision
  )
    throw new Error("Product or payment settings changed; refresh.");
  proof.rails = productRailDiagnostics({
    ...before,
    enabled: {
      hitpay: settings.hitpayEnabled,
      whatsapp: settings.whatsappEnabled,
      duitnow: settings.duitnowEnabled,
    },
    configured: {
      hitpay: settings.hitpayConfigured,
      whatsapp: settings.whatsappConfigured,
      duitnow: settings.duitnowConfigured,
    },
    domainRules: settings.domainRules,
  });
  proof.effective = railFlagsSchema.parse(
    Object.fromEntries(proof.rails.map((rail) => [rail.rail, rail.effective])),
  );
  if (before.boost && (!before.saved.hitpay || before.saved.whatsapp || before.saved.duitnow))
    proof.blockers.push("boost_rail_invalid");
  if (!Object.values(proof.effective).some(Boolean))
    proof.blockers.push("payment_rail_unavailable");
  return { product, proof };
}
/** Compatibility reader; kind/billing are always taken from the database snapshot. */
export async function readPublicationRailProof(
  id: string,
  _kind?: string | null,
  _billing?: string | null,
): Promise<PublicationRailProof> {
  return (await readPublicationState(id)).proof;
}
export async function readProductRailManagement(actor: string, id: string) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  return readView(z.string().uuid().parse(id));
}
function fingerprint(input: {
  product_id: string;
  payment_rails: RailFlags;
  revision: string;
  configuration_revision: string;
}) {
  return hash(input);
}
export async function manageProductRails(
  actor: string,
  raw: unknown,
  scope: "single" | "bulk" = "single",
) {
  const tool = scope === "bulk" ? "store_bulk_product_payment_rails" : TOOL;
  await assertStaff(actor, STORE_WRITE_ROLES);
  const input = productRailCommandSchema.parse(raw);
  if (!input.confirm_token) {
    if (input.revision || input.configuration_revision)
      throw new ProductRailError("invalid_input", "Preview must not include a revision.");
    const current = await readView(input.product_id),
      proposed = await readView(input.product_id, input.payment_rails);
    if (
      current.revision !== proposed.revision ||
      current.configuration_revision !== proposed.configuration_revision
    )
      throw new ProductRailError("stale_preview", "Settings changed; preview again.");
    if (scope === "bulk") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { merchantBulkRailEligible } = await import("./merchant-product-index");
      const { data, error } = await supabaseAdmin
        .from("products")
        .select("id,title,slug,status,is_active,catalog_visible,archived_at,draft_of")
        .eq("id", input.product_id)
        .maybeSingle();
      if (error || !data || data.draft_of !== null || !merchantBulkRailEligible(data))
        throw new ProductRailError("invalid_input", "Product is not eligible for bulk changes.");
      const checked = await snapshot(input.product_id);
      if (
        checked.revision !== current.revision ||
        checked.configuration_revision !== current.configuration_revision
      )
        throw new ProductRailError(
          "stale_preview",
          "Product or configuration changed; preview again.",
        );
    }
    const fp = fingerprint({
      product_id: input.product_id,
      payment_rails: input.payment_rails,
      revision: current.revision,
      configuration_revision: current.configuration_revision,
    });
    return productRailResultSchema.parse({
      state: "preview",
      current,
      proposed,
      blockers: productRailBlockers(proposed),
      confirm_token: issueConfirmToken({
        actorId: actor,
        tool,
        target: input.product_id,
        fingerprint: fp,
      }),
    });
  }
  if (!input.revision || !input.configuration_revision)
    throw new ProductRailError(
      "stale_preview",
      "Both preview revisions are required; request a new preview.",
    );
  const fp = fingerprint({
    product_id: input.product_id,
    payment_rails: input.payment_rails,
    revision: input.revision,
    configuration_revision: input.configuration_revision,
  });
  const verified = verifyConfirmToken({
    token: input.confirm_token,
    actorId: actor,
    tool,
    target: input.product_id,
    fingerprint: fp,
  });
  if (!verified.ok)
    throw new ProductRailError(
      verified.code,
      "Confirmation is invalid, stale or expired; request a new preview.",
    );
  const key = hash({ actor, nonce: verified.nonce });
  const current = await snapshot(input.product_id);
  let allowed: RailFlags = { hitpay: false, whatsapp: false, duitnow: false };
  if (
    current.revision === input.revision &&
    current.configuration_revision === input.configuration_revision
  ) {
    const proposed = await readView(input.product_id, input.payment_rails);
    if (
      proposed.revision !== input.revision ||
      proposed.configuration_revision !== input.configuration_revision
    )
      throw new ProductRailError("stale_preview", "Settings changed; preview again.");
    const blockers = productRailBlockers(proposed);
    if (blockers.length)
      throw new ProductRailError(
        proposed.boost &&
          (!proposed.saved.hitpay || proposed.saved.whatsapp || proposed.saved.duitnow)
          ? "rail_not_allowed_for_domain"
          : "product_needs_a_rail",
        blockers.join(" "),
      );
    allowed = railFlagsSchema.parse(
      Object.fromEntries(proposed.rails.map((r) => [r.rail, r.effective])),
    );
  }
  const result = await db.rpc("admin_confirm_product_payment_rails_v1", {
    p_actor: actor,
    p_product_id: input.product_id,
    p_rails: input.payment_rails,
    p_revision: input.revision,
    p_configuration_revision: input.configuration_revision,
    p_key: key,
    p_effective: allowed,
  });
  if (result.error) {
    const e = result.error;
    if (e.code === "PGRST202" || e.code === "42883")
      throw new ProductRailError(
        "feature_pending_migration",
        "Required rail confirmation migration is unavailable.",
      );
    if (e.message === "product_needs_effective_rail" || e.message === "product_needs_a_rail")
      throw new ProductRailError(
        "product_needs_a_rail",
        "Active paid products require an effective payment rail.",
      );
    if (e.message === "stale_preview")
      throw new ProductRailError(
        "stale_preview",
        "Product or payment settings changed; request a new preview.",
      );
    if (e.message === "operation_key_conflict")
      throw new ProductRailError(
        "idempotency_conflict",
        "Confirmation receipt belongs to a different request; do not retry with changed values.",
      );
    if (e.message === "rail_not_allowed_for_domain")
      throw new ProductRailError("rail_not_allowed_for_domain", "Boost XP permits HitPay only.");
    throw new ProductRailError(
      "product_rails_update_failed",
      "Product rail confirmation refused; reload and reconcile the prior receipt.",
    );
  }
  const receipt = z
    .object({ audit_id: z.string().uuid(), replayed: z.boolean(), revision: z.string() })
    .parse(result.data);
  let read_back: "verified" | "superseded" | "unavailable" = "unavailable";
  try {
    const v = await readView(input.product_id);
    read_back =
      v.revision === receipt.revision &&
      canonicalJson(v.saved) === canonicalJson(input.payment_rails)
        ? "verified"
        : "superseded";
  } catch {
    console.warn("Product rail receipt committed; read-back unavailable.");
  }
  return productRailResultSchema.parse({
    state: "confirmed",
    audit_id: receipt.audit_id,
    replayed: receipt.replayed,
    read_back,
  });
}

/** Bulk is intentionally a series of independently signed, audited operations.
 * No all-or-nothing claim and no invisible retry with a new operation key. */
export async function manageBulkProductRails(actor: string, raw: unknown) {
  const { bulkProductRailInput, bulkProductRailResult } = await import("./product-rail-policy");
  await assertStaff(actor, STORE_WRITE_ROLES);
  const request = bulkProductRailInput.parse(raw);
  const commands =
    request.phase === "preview"
      ? request.product_ids.map((product_id) => ({
          product_id,
          payment_rails: request.payment_rails,
        }))
      : request.commands;
  if (new Set(commands.map((c) => c.product_id)).size !== commands.length)
    throw new Error("Duplicate products in batch.");
  const items = [];
  // Small bounded batches avoid a 50-row sequential Worker timeout.
  for (let offset = 0; offset < commands.length; offset += 3) {
    const batch = await Promise.all(
      commands.slice(offset, offset + 3).map(async (command) => {
        try {
          const result = await manageProductRails(actor, command, "bulk");
          return { product_id: command.product_id, result, error: null };
        } catch (error) {
          const failure = productRailFailure(error);
          return { product_id: command.product_id, result: null, error: failure.message };
        }
      }),
    );
    items.push(...batch);
  }
  return bulkProductRailResult.parse({ phase: request.phase, items });
}
