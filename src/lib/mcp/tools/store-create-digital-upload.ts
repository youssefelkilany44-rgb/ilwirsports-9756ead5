import { createHash } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { safeStoreToolError } from "./_safe-store-error";
import {
  DIGITAL_BUCKET,
  buildDigitalAssetPath,
  validateDigitalAssetFile,
} from "@/lib/store/digital-asset-upload";

/**
 * 021 T043 / FR-027 — signed upload grant for one digital product file. Reuses the same policy helpers as the admin
 * route (`getDigitalAssetUploadUrl` in admin.functions.ts): the allow-list and 200 MB cap, the product-scoped path,
 * and `createSignedUploadUrl` on the private bucket.
 *
 * Supabase Storage docs (checked 2026-10-19): a signed upload URL is valid for 2 hours, and the caller needs
 * `objects` insert permission under RLS. The service client issues it here; the URL and token are returned once.
 *
 * Order matters: the preview is metadata only and mints nothing. Confirm verifies the diff hash, then writes the audit
 * row, then issues the grant. If the audit row cannot be written, no grant is issued (fail closed). A grant whose
 * storage call fails after the audit row leaves an audit row without a grant, and that is reported, not hidden.
 */
export const SIGNED_UPLOAD_TTL_SECONDS = 2 * 60 * 60;
const TOOL = "store_create_digital_upload" as const;

export default defineTool({
  name: "store_create_digital_upload",
  title: "Create a signed upload for a digital product file",
  description:
    "Staff only (admin/super_admin/store_manager). Issues a signed upload URL into the private store-digital bucket for one allow-listed file (pdf, zip, epub, mp4, mp3, png, jpg; max 200 MB). Call without confirm for the preview: metadata only, no grant. Call with confirm=true and that diff_hash to receive the URL, valid for 2 hours. The grant is audited before it is issued. After the upload, attach the file with store_attach_digital_asset using storage_path.",
  inputSchema: {
    product_id: z.string().uuid(),
    ext: z.string().min(2).max(5),
    bytes: z.number().int().min(0).nullable().optional(),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, ext, bytes, confirm, diff_hash, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;
    const extLower = ext.toLowerCase();

    const check = validateDigitalAssetFile({ filename: `upload.${extLower}`, bytes: bytes ?? null });
    if (!check.ok) return errorResult(check.message, check.code);

    const { data: product, error: readErr } = await sb
      .from("products")
      .select("id")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return safeStoreToolError(TOOL, "read the product", readErr, "read_failed");
    if (!product) return errorResult("Product not found", "not_found");

    // The hash binds who asked, for which product, and what file shape. The object path is minted at confirm.
    const diffHash = createHash("sha256")
      .update(JSON.stringify({ actor: guard.userId, product: product_id, tool: TOOL, ext: extLower, bytes: bytes ?? null }))
      .digest("hex");

    if (!confirm) {
      return jsonResult(
        {
          preview: {
            product_id,
            ext: extLower,
            bytes: bytes ?? null,
            bucket: DIGITAL_BUCKET,
            expires_in_seconds: SIGNED_UPLOAD_TTL_SECONDS,
            grant_issued: false,
          },
          diff_hash: diffHash,
          confirmation_required: true,
          next_action: "Confirm, then upload the file to signed_url with a PUT, and attach it with store_attach_digital_asset.",
        },
        "digital_upload",
      );
    }
    if (!diff_hash) {
      return errorResult("confirm=true needs the diff_hash from the preview. Call without confirm first.", "diff_hash_required");
    }
    if (diff_hash !== diffHash) {
      return errorResult("The request changed after the preview. Preview again for a new diff_hash.", "stale_preview");
    }

    const path = buildDigitalAssetPath(product_id, extLower);
    try {
      await logAdminMutation(sb, guard.userId, "store.product_asset_upload_grant", {
        tool: TOOL,
        table: "product_digital_assets",
        traceId: trace_id ?? null,
        rowCount: 0,
        extra: { product_id, ext: extLower, bytes: bytes ?? null, path, expires_in_seconds: SIGNED_UPLOAD_TTL_SECONDS },
      });
    } catch (error) {
      return safeStoreToolError(TOOL, "record the upload grant; no upload URL was issued", error, "audit_failed");
    }

    const { data: signed, error } = await sb.storage.from(DIGITAL_BUCKET).createSignedUploadUrl(path);
    if (error || !signed) {
      // The audit row already exists, so say so. Storage detail stays server-side.
      return errorResult(
        "The audit row was written but the upload URL could not be created. Preview again before retrying.",
        "grant_failed",
      );
    }
    return jsonResult(
      {
        product_id,
        path,
        signed_url: signed.signedUrl,
        token: signed.token,
        expires_in_seconds: SIGNED_UPLOAD_TTL_SECONDS,
      },
      "digital_upload",
    );
  },
});
