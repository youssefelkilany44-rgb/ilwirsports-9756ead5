import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { classifyToolError } from "../_telemetry";
import {
  cancelResponseBodyQuietly,
  readCappedResponseBody,
  ResponseBodyTooLargeError,
} from "@/lib/capped-response-body.server";
import {
  DIGITAL_BUCKET,
  MAX_DIGITAL_ASSET_BYTES,
  buildDigitalAssetPath,
  digitalAssetExt,
  inferDigitalTypeFromExt,
  isDigitalAssetPathFor,
  validateDigitalAssetFile,
  verifyDigitalAssetMagicBytes,
} from "@/lib/store/digital-asset-upload";

async function stampProductDigitalType(sb: any, productId: string, ext: string): Promise<string> {
  const inferred = inferDigitalTypeFromExt(ext);
  if (!sb || typeof sb.from !== "function") return inferred;
  try {
    const q = sb.from("products");
    if (!q || typeof q.select !== "function") return inferred;
    const { data: prod } = await q.select("metadata").eq("id", productId).maybeSingle();
    const currentMeta =
      prod?.metadata && typeof prod.metadata === "object" && !Array.isArray(prod.metadata)
        ? (prod.metadata as Record<string, unknown>)
        : {};
    const nextType =
      typeof currentMeta.digital_type === "string" && currentMeta.digital_type.trim() !== ""
        ? currentMeta.digital_type
        : inferred;
    const upd = sb.from("products");
    if (upd && typeof upd.update === "function") {
      await upd.update({ metadata: { ...currentMeta, digital_type: nextType } }).eq("id", productId);
    }
    return String(nextType);
  } catch (err) {
    console.warn("[store_attach_digital_asset] metadata.digital_type update skipped", (err as Error).message);
    return inferred;
  }
}

function safeDatabaseError(operation: string, error: unknown, failureCode?: string) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  const code = failureCode !== undefined && !postgresCode && mapped.code === "uncaught" ? failureCode : mapped.code;
  return errorResult(`store_attach_digital_asset: ${mapped.message} — ${hint}`, code);
}

/**
 * Two ways in, one attach authority:
 *  - file_url: fetch a URL (SSRF-guarded) into the private bucket, then attach. A failed attach removes the copy we made.
 *  - storage_path (021 T043): attach an object a signed upload already wrote. The object must exist at a path this
 *    product owns. A failed attach never removes it: the merchant uploaded it, not this call.
 * The storage_path helper is defined below the tool, and is reached only after the staff guard in the handler.
 */
export default defineTool({
  name: "store_attach_digital_asset",
  title: "Attach a digital file to a product",
  description:
    "Staff only (admin/super_admin/store_manager). Attaches one digital file to a product, through the product authority (version bump, old file kept). Give exactly one source: file_url (fetched through the SSRF guard into the private store-digital bucket, with allow-list and 200 MB checks), or storage_path (the object a store_create_digital_upload signed upload already wrote; it must exist, or the call is refused). Every call is audited. Never invent file content: only attach files the merchant owns or licenses.",

  inputSchema: {
    product_id: z.string().uuid(),
    file_url: z.string().url().max(2048).optional(),
    storage_path: z.string().min(1).max(512).optional(),
    filename: z.string().min(1).max(255).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async ({ product_id, file_url, storage_path, filename }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    if (file_url && storage_path) {
      return errorResult("Give either file_url or storage_path, not both.", "ambiguous_source");
    }
    if (storage_path) {
      return attachUploaded({ sb, userId: guard.userId, product_id, storage_path, filename });
    }
    if (!file_url) {
      return errorResult("Give a file_url to fetch, or the storage_path of an upload you already made.", "missing_source");
    }
    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(file_url);
    } catch (e) {
      return errorResult("store_attach_digital_asset: This URL cannot be fetched safely. — Provide a public HTTPS URL from a trusted host.", "url_blocked");
    }
    let res: Response;
    try {
      res = await fetch(file_url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      return errorResult("store_attach_digital_asset: The file could not be fetched. — Check that the public HTTPS URL is reachable and retry once.", "fetch_failed");
    }
    if (!res.ok) {
      await cancelResponseBodyQuietly(res.body);
      return errorResult(`File not reachable (HTTP ${res.status}).`, "fetch_failed");
    }
    let bytes: Uint8Array;
    try {
      bytes = await readCappedResponseBody(res, MAX_DIGITAL_ASSET_BYTES);
    } catch (error) {
      if (error instanceof ResponseBodyTooLargeError) {
        return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
      }
      return errorResult(
        "The file could not be read completely. Check the source and retry.",
        "fetch_failed",
      );
    }
    const name =
      filename?.trim() ||
      decodeURIComponent(new URL(file_url).pathname.split("/").pop() || "file");
    const ext = digitalAssetExt(name);
    const check = validateDigitalAssetFile({ filename: ext ? `file.${ext}` : name, bytes: bytes.byteLength });
    if (!check.ok) return errorResult(check.message, "type_rejected");
    const magicCheck = verifyDigitalAssetMagicBytes(ext, bytes.subarray(0, 512));
    if (!magicCheck.ok) return errorResult(magicCheck.message, "type_rejected");
    const path = buildDigitalAssetPath(product_id, ext);
    const { error: upErr } = await sb.storage
      .from(DIGITAL_BUCKET)
      .upload(path, bytes, { contentType: res.headers.get("content-type") || undefined, upsert: false });
    if (upErr) return safeDatabaseError("upload the digital file", upErr, "upload_failed");
    const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await attachDigitalAsset(
        { productId: product_id, storage_path: path, filename: name, mime: res.headers.get("content-type"), bytes: bytes.byteLength },
        { supabase: sb as never, userId: guard.userId },
      )) as Record<string, unknown>;
      const digital_type = await stampProductDigitalType(sb, product_id, ext);
      return jsonResult(
        withAuditOutcome(row, { product_id, version: row?.version ?? null, filename: name, bytes: bytes.byteLength, digital_type }),
        "digital_asset",
      );
    } catch (e) {
      await sb.storage.from(DIGITAL_BUCKET).remove([path]);
      return safeDatabaseError("attach the digital file to the product", e, "attach_failed");
    }
  },
});

async function attachUploaded(args: {
  sb: any;
  userId: string;
  product_id: string;
  storage_path: string;
  filename?: string;
}) {
  const { sb, userId, product_id, storage_path, filename } = args;
  if (!isDigitalAssetPathFor(storage_path, product_id)) {
    return errorResult("storage_path is not a digital asset path for this product.", "path_not_for_product");
  }
  const slash = storage_path.lastIndexOf("/");
  const dir = storage_path.slice(0, slash);
  const objectName = storage_path.slice(slash + 1);
  const bucket = sb.storage.from(DIGITAL_BUCKET);
  const { data: listed, error: listErr } = await bucket.list(dir, { search: objectName, limit: 10 });
  if (listErr) return safeDatabaseError("check the uploaded digital file", listErr, "list_failed");
  const object = (listed ?? []).find((o: { name: string }) => o.name === objectName) as
    | { name: string; metadata?: { size?: number; mimetype?: string } }
    | undefined;
  if (!object) return errorResult("No file is at that storage_path. Upload it with the signed URL first.", "object_missing");

  const size = Number(object.metadata?.size);
  const bytes = Number.isFinite(size) ? size : null;
  if (bytes !== null && bytes > MAX_DIGITAL_ASSET_BYTES) {
    return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
  }
  const name = filename?.trim() || objectName;
  const ext = digitalAssetExt(name);
  const check = validateDigitalAssetFile({ filename: ext ? `file.${ext}` : name, bytes });
  if (!check.ok) return errorResult(check.message, "type_rejected");

  if (typeof bucket.download === "function") {
    const { data: blob, error: dlErr } = await bucket.download(storage_path);
    if (dlErr) return safeDatabaseError("inspect the uploaded digital file header", dlErr, "read_failed");
    if (blob && typeof blob.slice === "function") {
      const headerBuf = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
      const magicCheck = verifyDigitalAssetMagicBytes(ext, headerBuf);
      if (!magicCheck.ok) return errorResult(magicCheck.message, "type_rejected");
    }
  }

  const mime = object.metadata?.mimetype ?? null;
  const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
  try {
    const row = (await attachDigitalAsset(
      { productId: product_id, storage_path, filename: name, mime, bytes },
      { supabase: sb as never, userId },
    )) as Record<string, unknown>;
    const digital_type = await stampProductDigitalType(sb, product_id, ext);
    return jsonResult(
      withAuditOutcome(row, { product_id, version: row?.version ?? null, filename: name, bytes, storage_path, digital_type }),
      "digital_asset",
    );
  } catch (e) {
    return safeDatabaseError("attach the uploaded digital file to the product", e, "attach_failed");
  }
}
