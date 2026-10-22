/**
 * Shared import-status lookup for the store import MCP tools.
 *
 * An import "run" is identified by its request id, which is also the draft
 * product's id — so status is read from the product row itself. No second
 * bookkeeping table can drift away from what actually exists in the catalog.
 */
import type { RecoveryAction } from "@/lib/product-source-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeDatabaseError } from "../_telemetry";

export type ImportStatus = {
  found: boolean;
  request_id: string;
  draft_id: string | null;
  draft_slug: string | null;
  status: "draft" | "published" | "not_found";
  published: boolean;
  extraction: Record<string, unknown> | null;
  publish_blockers: string[];
};

export type ImportStatusResult =
  | { ok: true; value: ImportStatus }
  | { ok: false; error: { code: string; message: string; sqlstate: string | null } };

export async function importStatusFor(
  supabaseAdmin: SupabaseClient,
  requestId: string,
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
        extraction: null,
        publish_blockers: [],
      },
    };
  }
  const metadata =
    typeof data.metadata === "object" && data.metadata !== null
      ? (data.metadata as Record<string, unknown>)
      : null;
  const imported =
    typeof metadata?.import === "object" && metadata.import !== null
      ? (metadata.import as Record<string, unknown>)
      : null;
  return {
    ok: true,
    value: {
      found: true,
      request_id: requestId,
      draft_id: data.id,
      draft_slug: data.slug,
      status: data.status === "published" ? "published" : "draft",
      published: Boolean(data.is_active),
      extraction: imported,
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
    upload_images: "Upload product images",
    import_dataset_advanced: "Import dataset (Advanced)",
    enter_manually: "Enter manually",
  };
  return actions.map((action) => ({ action, label: map[action] }));
}
