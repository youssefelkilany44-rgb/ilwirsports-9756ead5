/**
 * store_retry_import — re-run a failed import under a NEW request id.
 *
 * A retry never publishes and never overwrites an existing draft: if the
 * original request already produced one, the existing draft is returned
 * untouched so an operator's edits cannot be silently replaced.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { projectImportRead } from "@/lib/mcp/import-read-contract.server";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor } from "@/lib/mcp/import-status.server";
import importMarketplaceProduct from "./store-import-marketplace-product";

export default defineTool({
  name: "store_retry_import",
  title: "Retry a failed product import",
  description:
    "Admin-only. Retries reading a product listing, optionally with a different extractor, and creates a private draft only after confirm=true — the same preview-then-confirm workflow as store_import_marketplace_product. Existing drafts are returned unchanged; nothing is published.",
  inputSchema: {
    url: z.string().url(),
    original_request_id: z.string().uuid().optional().nullable(),
    retry_request_id: z.string().uuid(),
    confirm: z.boolean().default(false),
    preferred_extractor: z
      .enum(["direct_html", "public_reader", "apify_actor", "firecrawl_product"])
      .optional()
      .nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  handler: async (
    { url, original_request_id, retry_request_id, preferred_extractor, confirm },
    ctx,
  ) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (original_request_id) {
      const prior = await importStatusFor(supabaseServiceRole(), original_request_id, { actorId: guard.userId, sourceUrl: url });
      if (!prior.ok) {
        return errorResult(
          "store_retry_import: Could not check the original import. — Retry once; if it repeats, ask an admin to check database access.",
          prior.error.code,
        );
      }
      if (prior.value.found) {
        if (prior.value.replay_matches === false) {
          return errorResult("This request belongs to another import — start a new request.", "import_request_conflict");
        }
        if (prior.value.replay_matches === null) {
          return errorResult(`Draft ${original_request_id} exists, but its original request could not be verified — open the existing draft and review it.`, "draft_import_unconfirmed");
        }
        if (prior.value.variant_save_confirmed !== true) {
          return errorResult(`Draft ${original_request_id} exists, but its current variants could not be verified against the original import — open the draft and review its variants before publishing or retrying.`, "draft_variants_unconfirmed");
        }
        try{return jsonResult({ ...projectImportRead(prior.value), retried: false, reason: "draft_already_exists" });}
        catch{return errorResult("Could not verify the existing import observation.","backend_contract_error");}
      }
    }

    return importMarketplaceProduct.handler(
      {
        url,
        preferred_extractor: preferred_extractor ?? "apify_actor",
        request_id: retry_request_id,
        confirm,
      },
      ctx,
    );
  },
});
