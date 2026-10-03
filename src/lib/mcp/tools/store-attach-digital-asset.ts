import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import {
  DIGITAL_BUCKET,
  MAX_DIGITAL_ASSET_BYTES,
  buildDigitalAssetPath,
  digitalAssetExt,
  validateDigitalAssetFile,
} from "@/lib/store/digital-asset-upload";

export default defineTool({
  name: "store_attach_digital_asset",
  title: "Attach a digital file to a product (URL fetch)",
  description:
    "Staff only (admin/super_admin/store_manager). Fetches a file URL (SSRF-guarded) into the private store-digital bucket with allow-list + 200 MB checks, then attaches it via the product authority (version bump, old file kept). Every call is audited. Never invent file content: only attach files the merchant owns or licenses.",

  inputSchema: {
    product_id: z.string().uuid(),
    file_url: z.string().url().max(2048),
    filename: z.string().min(1).max(255).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async ({ product_id, file_url, filename, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(file_url);
    } catch (e) {
      return errorResult(
        `URL blocked by SSRF security guard: ${e instanceof Error ? e.message : "untrusted address"}`,
        "url_blocked",
      );
    }
    let res: Response;
    try {
      res = await fetch(file_url, { signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      return errorResult(`Fetch failed: ${e instanceof Error ? e.message : "unknown error"}`, "fetch_failed");
    }
    if (!res.ok) return errorResult(`File not reachable (HTTP ${res.status}).`, "fetch_failed");
    const length = Number(res.headers.get("content-length") ?? "0");
    if (Number.isFinite(length) && length > MAX_DIGITAL_ASSET_BYTES) {
      return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_DIGITAL_ASSET_BYTES) {
      return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
    }
    const name =
      filename?.trim() ||
      decodeURIComponent(new URL(file_url).pathname.split("/").pop() || "file");
    const ext = digitalAssetExt(name);
    const check = validateDigitalAssetFile({ filename: ext ? `file.${ext}` : name, bytes: bytes.byteLength });
    if (!check.ok) return errorResult(check.message, "type_rejected");
    const path = buildDigitalAssetPath(product_id, ext);
    const { error: upErr } = await sb.storage
      .from(DIGITAL_BUCKET)
      .upload(path, bytes, { contentType: res.headers.get("content-type") || undefined, upsert: false });
    if (upErr) return errorResult(`Bucket upload failed: ${upErr.message}`, "upload_failed");
    const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await attachDigitalAsset(
        { productId: product_id, storage_path: path, filename: name, mime: res.headers.get("content-type"), bytes: bytes.byteLength },
        { supabase: sb as never, userId: guard.userId },
      )) as Record<string, unknown>;
      await logAdminMutation(sb, guard.userId, "store.product_asset_attach", {
        tool: "store_attach_digital_asset",
        table: "product_digital_assets",
        traceId: trace_id ?? null,
        rowCount: 1,
        extra: { product_id, version: row?.version ?? null },
      });
      return jsonResult(
        { product_id, version: row?.version ?? null, filename: name, bytes: bytes.byteLength },
        "digital_asset",
      );
    } catch (e) {
      await sb.storage.from(DIGITAL_BUCKET).remove([path]);
      return errorResult(e instanceof Error ? e.message : "Attach failed", "attach_failed");
    }
  },
});
