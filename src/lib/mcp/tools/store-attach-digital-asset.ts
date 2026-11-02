import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { classifyToolError } from "../_telemetry";
import { cancelResponseBodyQuietly } from "@/lib/capped-response-body.server";
import {
  AssetStreamError,
  prepareAssetStream,
  readAssetPrefix,
} from "@/lib/mcp/digital-asset-stream.server";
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

type ServiceRole = ReturnType<typeof supabaseServiceRole>;
type StorageBucket = ReturnType<ServiceRole["storage"]["from"]>;

async function stampProductDigitalType(
  sb: ServiceRole,
  productId: string,
  ext: string,
): Promise<string> {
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
      await upd
        .update({ metadata: { ...currentMeta, digital_type: nextType } })
        .eq("id", productId);
    }
    return String(nextType);
  } catch (err) {
    console.warn(
      "[store_attach_digital_asset] metadata.digital_type update skipped",
      (err as Error).message,
    );
    return inferred;
  }
}

function safeDatabaseError(
  operation: string,
  error: unknown,
  failureCode?: string,
  recoveryHint?: string,
) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint =
    recoveryHint ??
    mapped.hint ??
    "Retry once; if it repeats, ask a store admin to check this operation.";
  const code =
    failureCode !== undefined && !postgresCode && mapped.code === "uncaught"
      ? failureCode
      : mapped.code;
  return errorResult(`store_attach_digital_asset: ${mapped.message} — ${hint}`, code);
}

// The upload may fail after Storage has already created an object. The private
// marker distinguishes this invocation from a pre-existing object at the key.
async function ownedImportInfo(bucket: StorageBucket, path: string, importId: string) {
  try {
    const { data, error } = await bucket.info(path);
    const metadata = data?.metadata as Record<string, unknown> | undefined;
    const userMetadata = (data as { userMetadata?: Record<string, unknown> } | null)?.userMetadata;
    return !error &&
      (metadata?.ilwirImportId === importId || userMetadata?.ilwirImportId === importId)
      ? data
      : null;
  } catch {
    return null;
  }
}

async function cleanupOwnedImport(
  bucket: StorageBucket,
  path: string,
  importId: string,
): Promise<boolean> {
  const object = await ownedImportInfo(bucket, path, importId);
  if (!object) return false;
  try {
    const { error } = await bucket.remove([path]);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Two ways in, one attach authority:
 *  - file_url: fetch a URL (SSRF-guarded) into the private bucket, then attach. Failed uploads clean up only verified owned copies.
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
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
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
      return errorResult(
        "Give a file_url to fetch, or the storage_path of an upload you already made.",
        "missing_source",
      );
    }
    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(file_url);
    } catch (e) {
      return errorResult(
        "store_attach_digital_asset: This URL cannot be fetched safely. — Provide a public HTTPS URL from a trusted host.",
        "url_blocked",
      );
    }
    let res: Response;
    try {
      res = await fetch(file_url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      return errorResult(
        "store_attach_digital_asset: The file could not be fetched. — Check that the public HTTPS URL is reachable and retry once.",
        "fetch_failed",
      );
    }
    if (!res.ok) {
      await cancelResponseBodyQuietly(res.body);
      return errorResult(`File not reachable (HTTP ${res.status}).`, "fetch_failed");
    }
    if (res.status === 206 || res.headers.has("content-range")) {
      await cancelResponseBodyQuietly(res.body);
      return errorResult(
        "The source returned only part of the file. Provide the full file and retry.",
        "fetch_failed",
      );
    }
    let name: string;
    try {
      name =
        filename?.trim() ||
        decodeURIComponent(new URL(file_url).pathname.split("/").pop() || "file");
    } catch {
      await cancelResponseBodyQuietly(res.body);
      return errorResult(
        "The file name could not be read. Provide a valid filename.",
        "type_rejected",
      );
    }
    const ext = digitalAssetExt(name);
    const check = validateDigitalAssetFile({ filename: ext ? `file.${ext}` : name, bytes: null });
    if (!check.ok) {
      await cancelResponseBodyQuietly(res.body);
      return errorResult(check.message, "type_rejected");
    }
    let source: Awaited<ReturnType<typeof prepareAssetStream>>;
    try {
      source = await prepareAssetStream(res, MAX_DIGITAL_ASSET_BYTES);
    } catch (error) {
      if (error instanceof AssetStreamError && error.reason === "too_large") {
        return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
      }
      return errorResult(
        "The file could not be read completely. Check the source and retry.",
        "fetch_failed",
      );
    }
    const magicCheck = verifyDigitalAssetMagicBytes(ext, source.header);
    if (!magicCheck.ok) {
      await source.cancel();
      return errorResult(magicCheck.message, "type_rejected");
    }
    if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") {
      await source.cancel();
      return errorResult(
        "Secure streaming upload is unavailable. Use a signed upload and retry.",
        "upload_failed",
      );
    }
    const importId = crypto.randomUUID();
    const path = buildDigitalAssetPath(product_id, ext);
    const bucket = sb.storage.from(DIGITAL_BUCKET);
    let uploadError: unknown;
    try {
      const result = await bucket.upload(path, source.stream, {
        contentType: res.headers.get("content-type") || undefined,
        upsert: false,
        metadata: { ilwirImportId: importId },
      });
      uploadError = result.error;
    } catch (error) {
      uploadError = error;
    }
    if (uploadError || !source.complete) {
      await source.cancel();
      const cleaned = await cleanupOwnedImport(bucket, path, importId);
      const suffix = cleaned
        ? ""
        : ` Storage cleanup could not be confirmed for ${path}; ask a store admin to check.`;
      if (source.failure?.reason === "too_large") {
        return errorResult(
          `File is larger than the 200 MB digital asset limit.${suffix}`,
          "too_large",
        );
      }
      if (source.failure) {
        return errorResult(
          `The file could not be read completely. Check the source and retry.${suffix}`,
          "fetch_failed",
        );
      }
      return errorResult(
        `The streaming upload did not complete. Use a signed upload and retry.${suffix}`,
        "upload_failed",
      );
    }
    const stored = await ownedImportInfo(bucket, path, importId);
    if (!stored || stored.size !== source.bytes) {
      const cleaned = await cleanupOwnedImport(bucket, path, importId);
      const suffix = cleaned
        ? ""
        : ` Storage cleanup could not be confirmed for ${path}; ask a store admin to check.`;
      return errorResult(
        `The stored file could not be verified. Use a signed upload and retry.${suffix}`,
        "upload_failed",
      );
    }
    const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await attachDigitalAsset(
        {
          productId: product_id,
          storage_path: path,
          filename: name,
          mime: res.headers.get("content-type"),
          bytes: source.bytes,
        },
        { supabase: sb as never, userId: guard.userId },
      )) as Record<string, unknown>;
      const digital_type = await stampProductDigitalType(sb, product_id, ext);
      return jsonResult(
        withAuditOutcome(row, {
          product_id,
          version: row?.version ?? null,
          filename: name,
          bytes: source.bytes,
          digital_type,
        }),
        "digital_asset",
      );
    } catch (e) {
      // An authority response can fail after the database committed. Keep the
      // object until an admin can confirm whether a row references it.
      return safeDatabaseError(
        "attach the digital file to the product",
        e,
        "attach_failed",
        `Check the product before retrying; the uploaded object remains at ${path}.`,
      );
    }
  },
});

async function attachUploaded(args: {
  sb: ServiceRole;
  userId: string;
  product_id: string;
  storage_path: string;
  filename?: string;
}) {
  const { sb, userId, product_id, storage_path, filename } = args;
  const productPrefix = `digital/${product_id}/`;
  const key = storage_path.slice(productPrefix.length);
  if (
    !isDigitalAssetPathFor(storage_path, product_id) ||
    !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(key)
  ) {
    return errorResult(
      "storage_path is not a digital asset path for this product.",
      "path_not_for_product",
    );
  }
  const slash = storage_path.lastIndexOf("/");
  const dir = storage_path.slice(0, slash);
  const objectName = storage_path.slice(slash + 1);
  const bucket = sb.storage.from(DIGITAL_BUCKET);
  const { data: listed, error: listErr } = await bucket.list(dir, {
    search: objectName,
    limit: 10,
  });
  if (listErr) return safeDatabaseError("check the uploaded digital file", listErr, "list_failed");
  const object = (listed ?? []).find((o: { name: string }) => o.name === objectName) as
    | { name: string; metadata?: { size?: number; mimetype?: string } }
    | undefined;
  if (!object)
    return errorResult(
      "No file is at that storage_path. Upload it with the signed URL first.",
      "object_missing",
    );

  const size = object.metadata?.size;
  if (!Number.isSafeInteger(size) || (size as number) <= 0) {
    return errorResult(
      "The uploaded file size could not be verified. Upload the file again and retry.",
      "read_failed",
    );
  }
  const bytes = size as number;
  if (bytes > MAX_DIGITAL_ASSET_BYTES) {
    return errorResult("File is larger than the 200 MB digital asset limit.", "too_large");
  }
  const name = filename?.trim() || objectName;
  const ext = digitalAssetExt(name);
  const check = validateDigitalAssetFile({ filename: ext ? `file.${ext}` : name, bytes });
  if (!check.ok) return errorResult(check.message, "type_rejected");

  let header: Uint8Array;
  try {
    const { data, error } = await bucket.createSignedUrl(storage_path, 60);
    if (error || !data?.signedUrl) throw new Error("Could not sign object");
    const response = await fetch(data.signedUrl, {
      headers: { Range: "bytes=0-511" },
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    header = await readAssetPrefix(response, bytes);
  } catch {
    return errorResult(
      "The uploaded file header could not be inspected. Retry the signed upload.",
      "read_failed",
    );
  }
  const magicCheck = verifyDigitalAssetMagicBytes(ext, header);
  if (!magicCheck.ok) return errorResult(magicCheck.message, "type_rejected");

  const mime = object.metadata?.mimetype ?? null;
  const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");
  try {
    const row = (await attachDigitalAsset(
      { productId: product_id, storage_path, filename: name, mime, bytes },
      { supabase: sb as never, userId },
    )) as Record<string, unknown>;
    const digital_type = await stampProductDigitalType(sb, product_id, ext);
    return jsonResult(
      withAuditOutcome(row, {
        product_id,
        version: row?.version ?? null,
        filename: name,
        bytes,
        storage_path,
        digital_type,
      }),
      "digital_asset",
    );
  } catch (e) {
    return safeDatabaseError("attach the uploaded digital file to the product", e, "attach_failed");
  }
}
