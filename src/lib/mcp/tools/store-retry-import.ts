/**
 * store_retry_import — re-run a failed import under a NEW request id.
 *
 * A retry never publishes and never overwrites an existing draft: if the
 * original request already produced one, the existing draft is returned
 * untouched so an operator's edits cannot be silently replaced.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor } from "./_import-status";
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
      .enum(["direct_html", "public_reader", "apify_actor"])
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
      const prior = await importStatusFor(supabaseServiceRole(), original_request_id);
      if (!prior.ok) {
        return errorResult(
          "store_retry_import: Could not check the original import. — Retry once; if it repeats, ask an admin to check database access.",
          prior.error.code,
        );
      }
      if (prior.value.found)
        return jsonResult({ ...prior.value, retried: false, reason: "draft_already_exists" });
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
