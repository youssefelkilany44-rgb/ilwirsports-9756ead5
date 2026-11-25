/**
 * store_import_marketplace_product — source-aware marketplace ingestion.
 *
 * Creates a private DRAFT and nothing else. There is no publish path in this
 * tool, no retail price, and no invented fact: a field the source did not prove
 * is reported under `missing_fields`, never filled in.
 *
 * Protocol (spec 025 S013, owner decision): preview first, then confirm. The
 * first call reads the listing and returns what it found without writing; the
 * second call with `confirm=true` creates the inactive draft. This is the same
 * workflow as `import_product_url_as_draft`, so an assistant does not have to
 * remember two different import contracts.
 *
 * Idempotency: `request_id` is the draft's product id, so the same request
 * repeated returns the same draft instead of a duplicate product.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { projectImportRead } from "@/lib/mcp/import-read-contract.server";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor, recoveryLabels } from "@/lib/mcp/import-status.server";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask an admin to check database access.";
  return errorResult(`store_import_marketplace_product: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "store_import_marketplace_product",
  title: "Import a marketplace product URL as a private draft",
  description:
    "Admin-only. Reads a product listing (Shopee, AliExpress, Amazon or a generic public page) through the matching extractor, shows what it found, and creates an INACTIVE ILWIR draft only after confirm=true. Never publishes, never invents price, stock, identifiers or rights.",
  inputSchema: {
    url: z.string().url(),
    preferred_extractor: z
      .enum(["direct_html", "public_reader", "apify_actor", "firecrawl_product"])
      .optional()
      .nullable(),
    request_id: z.string().uuid(),
    confirm: z.boolean().default(false),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  handler: async ({ url, preferred_extractor, request_id, confirm }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const supabaseAdmin = supabaseServiceRole();

    // Same request id twice = same draft. Never a second product.
    const existing = await importStatusFor(supabaseAdmin, request_id, { actorId: guard.userId, sourceUrl: url });
    if (!existing.ok) {
      return errorResult(
        "store_import_marketplace_product: Could not check whether this import already exists. — Retry once; if it repeats, ask an admin to check database access.",
        existing.error.code,
      );
    }
    if (existing.value.found) {
      if (existing.value.replay_matches === false) {
        return errorResult("This request belongs to another import — start a new request.", "import_request_conflict");
      }
      if (existing.value.replay_matches === null) {
        return errorResult(`Draft ${request_id} exists, but its original request could not be verified — open the existing draft and review it.`, "draft_import_unconfirmed");
      }
      if (existing.value.variant_save_confirmed !== true) {
        return errorResult(`Draft ${request_id} exists, but its current variants could not be verified against the original import — open the draft and review its variants before publishing or retrying.`, "draft_variants_unconfirmed");
      }
      try{return jsonResult({ ...projectImportRead(existing.value), idempotent_replay: true });}
        catch{return errorResult("Could not verify the existing import observation.","backend_contract_error");}
    }

    const { extractProductImportPreview } = await import("@/lib/product-import.functions");
    const { normalizeImportedProduct } = await import("@/lib/product-import-normalize");
    const { persistImportDraft } = await import("@/lib/import-draft.server");

    let preview: Awaited<ReturnType<typeof extractProductImportPreview>>;
    try {
      preview = await extractProductImportPreview(url, {
        preferredExtractor: preferred_extractor ?? null,
      });
    } catch {
      return errorResult(
        "store_import_marketplace_product: The listing could not be read safely. — Check that the listing is publicly reachable and retry with a supported extractor.",
        "source_unavailable",
      );
    }

    const c = preview.canonical;
    const missing = missingFields(c);

    if (!preview.title && !preview.description && c.images.length === 0) {
      // Fail closed: no partial product, no guessed fields.
      return jsonResult({
        detected_source: c.source_provider,
        extraction_status: "failed",
        draft_id: null,
        extracted: {},
        missing_fields: missing,
        warnings: [preview.message ?? "No product facts could be read."],
        confidence: 0,
        attempts: preview.attempts,
        recovery_actions: recoveryLabels(preview.recovery),
      });
    }

    if (!confirm) {
      // Same shape as import_product_url_as_draft's preview, so an assistant can
      // follow one contract for every import entry point.
      return jsonResult(
        {
          preview: {
            source_url: url,
            provider: c.source_provider,
            preferred_extractor: preferred_extractor ?? null,
            extracted: {
              title: preview.title,
              description: preview.description,
              supplier_price_cents: c.supplier_price_cents,
              currency: c.currency,
              brand: preview.brand,
              product_type: preview.product_type,
              gtin: preview.gtin,
              mpn: preview.mpn,
              images: preview.images.slice(0, 6),
              variant_count: c.variants.length,
            },
            attempts: preview.attempts,
            degraded: preview.degraded,
            message: preview.message,
            recovery: preview.recovery,
            draft_write: {
              will_create_inactive_draft: true,
              will_publish: false,
              request_id,
            },
            missing_truth: missing,
          },
          confirmation_required: true,
          next_action:
            "Review the extracted facts, then call again with the same request_id and confirm=true to create the inactive draft.",
        },
        "product_import_preview",
      );
    }

    const normalized = normalizeImportedProduct({
      url,
      title: preview.title,
      description: preview.description,
      images: preview.images,
      price_cents: preview.price_cents,
      currency: preview.currency,
      brand: preview.brand,
      product_type: preview.product_type,
      gtin: preview.gtin,
      mpn: preview.mpn,
      variants: c.variants.map((v) => ({
        size: v.size,
        color: v.color,
        sku: v.sku,
        price_cents: v.price_cents,
        stock: v.stock,
        gtin: v.gtin,
        mpn: v.mpn,
        raw_options: v.raw_options,
        source_variant_id: v.source_variant_id,
      })),
      source_product_id: c.source_product_id,
      stock_signal: c.stock_signal,
      shipping_facts: c.shipping_facts,
      confidence: c.confidence,
      extractor: c.extractor,
      warnings: c.warnings,
    });

    let draft: Awaited<ReturnType<typeof persistImportDraft>>;
    try {
      draft = await persistImportDraft(supabaseAdmin, guard.userId, request_id, normalized);
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "ImportDraftVariantsUnconfirmedError") {
        return errorResult(`Draft ${request_id} was saved, but its variants could not be confirmed — open the draft and retry saving its variants.`, "draft_variants_unconfirmed");
      }
      return safeDatabaseError("save the imported product draft", e);
    }

    if(draft.recovered){
      // A concurrent commit may have won after our first lookup. Never return
      // fresh extraction as the existing row's truth or assert it is unpublished.
      try{
        const recovered=await importStatusFor(supabaseAdmin,request_id,{actorId:guard.userId,sourceUrl:url});
        if(!recovered.ok||!recovered.value.found||recovered.value.replay_matches!==true||recovered.value.variant_save_confirmed!==true)
          return errorResult("Existing draft was recovered but current import state could not be verified. Review it before retrying.","draft_import_unconfirmed");
        return jsonResult({...projectImportRead(recovered.value),idempotent_replay:true});
      }catch{return errorResult("Existing draft was recovered but could not be read safely. Review it before retrying.","draft_import_unconfirmed");}
    }
    return jsonResult({
      detected_source: c.source_provider,
      extraction_status: preview.degraded ? "partial" : "success",
      draft_id: draft.id,
      draft_slug: draft.slug,
      published: false,
      extracted: {
        title: normalized.title,
        description: normalized.description,
        supplier_price_cents: normalized.supplierPriceCents,
        currency: normalized.currency,
        images: normalized.images,
        variants: normalized.variants,
        source_product_id: normalized.sourceProductId,
        stock_signal_claim: normalized.stockSignal,
        shipping_facts_claim: normalized.shippingFacts,
      },
      missing_fields: missing,
      warnings: [...c.warnings, ...normalized.publishBlockers],
      confidence: c.confidence,
      attempts: preview.attempts,
      recovery_actions: recoveryLabels(preview.recovery),
    });
  },
});

export function missingFields(c: {
  title: string | null;
  description: string | null;
  images: string[];
  supplier_price_cents: number | null;
  currency: string | null;
  variants: unknown[];
  gtin: string | null;
  mpn: string | null;
  stock_signal: string | null;
}): string[] {
  const missing: string[] = [];
  if (!c.title) missing.push("title");
  if (!c.description) missing.push("description");
  if (c.images.length === 0) missing.push("images");
  if (c.supplier_price_cents == null) missing.push("supplier_price");
  if (!c.currency) missing.push("currency");
  if (c.variants.length === 0) missing.push("variants");
  if (!c.gtin) missing.push("gtin");
  if (!c.mpn) missing.push("mpn");
  if (!c.stock_signal) missing.push("stock");
  return missing;
}
