/**
 * Shared import-status lookup for the store import MCP tools.
 *
 * An import "run" is identified by its request id, which is also the draft
 * product's id — so status is read from the product row itself. No second
 * bookkeeping table can drift away from what actually exists in the catalog.
 */
import type { RecoveryAction } from "@/lib/product-source-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeDatabaseError } from "./_telemetry";
import { hashImportSource,validImportHash } from "@/lib/import-receipt";

export type ImportStatus = {
  found: boolean;
  request_id: string;
  draft_id: string | null;
  draft_slug: string | null;
  status: "draft" | "scheduled" | "published" | "archived" | "unknown" | "not_found";
  published: boolean;
  active: boolean | null;
  extraction: Record<string, unknown> | null;
  publish_blockers: string[];
  variant_save_confirmed: boolean | null;
  replay_matches: boolean | null;
};

export type ImportStatusResult =
  | { ok: true; value: ImportStatus }
  | { ok: false; error: { code: string; message: string; sqlstate: string | null } };

export async function importStatusFor(
  supabaseAdmin: SupabaseClient,
  requestId: string,
  replay?: { actorId: string; sourceUrl: string },
): Promise<ImportStatusResult> {
  const { data, error } = await supabaseAdmin
    .from("products")
    .select("id, slug, status, is_active, metadata")
    .eq("id", requestId)
    .maybeSingle();
  if (error) {
    const sqlstate =
      typeof error.code === "string" && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error.code.trim().toUpperCase())
        ? error.code.trim().toUpperCase()
        : null;
    const classified = safeDatabaseError(sqlstate, "read_failed");
    return {
      ok: false,
      error: {
        code: classified.code,
        message: classified.message,
        sqlstate,
      },
    };
  }
  if (data === null) {
    return {
      ok: true,
      value: {
        found: false,
        request_id: requestId,
        draft_id: null,
        draft_slug: null,
        status: "not_found",
        published: false,
        active: null,
        extraction: null,
        publish_blockers: [],
        variant_save_confirmed: null,
        replay_matches: null,
      },
    };
  }
  if(typeof data?.id!=="string"||data.id.toLowerCase()!==requestId.toLowerCase())
    return {ok:false,error:{code:"backend_contract_error",message:"Could not verify import row identity.",sqlstate:null}};
  const metadata =
    typeof data.metadata === "object" && data.metadata !== null
      ? (data.metadata as Record<string, unknown>)
      : null;
  const imported =
    typeof metadata?.import === "object" && metadata.import !== null && !Array.isArray(metadata.import)
      ? (metadata.import as Record<string, unknown>)
      : null;
  const receipt =
    typeof metadata?.import_request === "object" && metadata.import_request !== null && !Array.isArray(metadata.import_request)
      ? (metadata.import_request as Record<string, unknown>)
      : null;
  const receiptActor = receipt?.actor_id;
  const sourceUrl = imported?.source_url;
  const hasBinding = receipt?.version === 1 && typeof receiptActor === "string" && typeof sourceUrl === "string" &&
    validImportHash(receipt.payload_hash) && validImportHash(receipt.source_url_hash);
  // Historical metadata without the additive source hash stays unverified.
  // The full payload hash cannot be reconstructed from later edited products.
  const replayMatches = replay && hasBinding
    ? receiptActor === replay.actorId && sourceUrl === replay.sourceUrl &&
      receipt.source_url_hash === await hashImportSource(replay.sourceUrl)
    : null;
  let variantsConfirmed: boolean | null = null;
  if (Array.isArray(imported?.variant_claims) && (!replay || replayMatches === true)) {
    const { verifyImportDraftVariants } = await import("@/lib/import-draft.server");
    variantsConfirmed = await verifyImportDraftVariants(supabaseAdmin, requestId, imported.variant_claims);
  }
  return {
    ok: true,
    value: {
      found: true,
      request_id: requestId,
      draft_id: data.id,
      draft_slug: data.slug,
      status: data.status === "draft" || data.status === "scheduled" || data.status === "published" || data.status === "archived" ? data.status : "unknown",
      published: data.status === "published" && data.is_active === true,
      active: typeof data.is_active === "boolean" ? data.is_active : null,
      extraction: imported,
      variant_save_confirmed: variantsConfirmed,
      replay_matches: replayMatches,
      publish_blockers: Array.isArray(imported?.publish_blockers)
        ? imported.publish_blockers.filter((value): value is string => typeof value === "string")
        : [],
    },
  };
}

/** Plain-language recovery paths — an admin never reads machine jargon. */
export function recoveryLabels(
  actions: RecoveryAction[],
): Array<{ action: string; label: string }> {
  const map: Record<RecoveryAction, string> = {
    retry_browser_import: "Retry with browser import",
    retry_firecrawl_import: "Try Firecrawl product reader (project connection required)",
    upload_images: "Upload product images",
    import_dataset_advanced: "Import dataset (Advanced)",
    enter_manually: "Enter manually",
  };
  return actions.map((action) => ({ action, label: map[action] }));
}
