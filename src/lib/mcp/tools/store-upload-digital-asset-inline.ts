import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { safeStoreToolError } from "./_safe-store-error";
import { decodeInlineDigitalAsset } from "@/lib/mcp/inline-digital-asset.server";
import { DIGITAL_BUCKET, buildDigitalAssetPath } from "@/lib/store/digital-asset-upload";

/**
 * Direct owner/staff MCP binary upload. Private storage and canonical
 * product-authority attachment, no Google Drive and no public source URL.
 * Larger files use store_create_digital_upload + signed PUT + storage_path.
 */
export default defineTool({
  name: "store_upload_digital_asset_inline",
  title: "Upload a small PDF or digital file directly from an AI agent",
  description: "Authenticated store staff: provide the complete Base64 bytes of an owned PDF/asset (max 4 MiB), product_id, filename and optional SHA-256 checksum. The tool verifies actual file signatures, writes to private store-digital storage and attaches via canonical audited product authority; does not publish. For bigger files use store_create_digital_upload, then store_attach_digital_asset with storage_path. Never upload a path or a guessed URL as file bytes.",
  inputSchema: {
    product_id: z.string().uuid(),
    filename: z.string().min(5).max(255),
    file_base64: z.string().min(8).max(5_600_000),
    sha256: z.string().regex(/^[0-9a-fA-F]{64}$/).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, filename, file_base64, sha256 }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const decoded = decodeInlineDigitalAsset(filename, file_base64, sha256);
    if (!decoded.ok) return errorResult(decoded.message, decoded.code);

    const sb = supabaseServiceRole();
    const { data: product, error: productError } = await sb.from("products")
      .select("id, product_kind").eq("id", product_id).maybeSingle();
    if (productError) return safeStoreToolError("store_upload_digital_asset_inline", "read product", productError, "read_failed");
    if (!product) return errorResult("Product does not exist.", "not_found");
    if (product.product_kind !== "digital_download") {
      return errorResult("Only digital-download products accept a digital file. Use product-media tools for photographs.", "wrong_product_kind");
    }

    const storage_path = buildDigitalAssetPath(product_id, decoded.ext);
    const bucket = sb.storage.from(DIGITAL_BUCKET);
    const { error: uploadError } = await bucket.upload(storage_path, decoded.bytes, {
      upsert: false, contentType: decoded.mime, metadata: { sha256: decoded.sha256 },
    });
    if (uploadError) return safeStoreToolError("store_upload_digital_asset_inline", "upload private file", uploadError, "upload_failed");

    const { data: verified, error: verifiedError } = await bucket.info(storage_path);
    if (verifiedError || !verified || verified.size !== decoded.bytes.length) {
      // The unique path is created by this call, not borrowed from another customer.
      await bucket.remove([storage_path]);
      return errorResult("The stored object size did not match the submitted file. No product change was made.", "storage_verification_failed");
    }
    try {
      const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
      const row = await attachDigitalAsset({
        productId: product_id, storage_path, filename, mime: decoded.mime, bytes: decoded.bytes.length,
      }, { supabase: sb as never, userId: guard.userId });
      return jsonResult({
        product_id, storage_path, sha256: decoded.sha256, bytes: decoded.bytes.length,
        private_storage: true, attached: row, published: false,
        next_action: "Run admin_diagnose_product and preview publication. A public product also requires licensed product imagery.",
      }, "digital_asset");
    } catch (error) {
      // Authority may have committed before a network timeout. Retain the
      // immutable uploaded object and return a retryable storage_path.
      return safeStoreToolError(
        "store_upload_digital_asset_inline",
        "attach uploaded file; check product before retrying at storage_path " + storage_path,
        error, "attach_failed",
      );
    }
  },
});
