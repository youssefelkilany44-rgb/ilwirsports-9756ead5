/**
 * R201 private storage proxy. Only invoked after server-side ownership and
 * active entitlement checks; never returns a Supabase signed URL to users.
 * Bounded buffered Supabase Storage download (64MiB max), no-store, attachment.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DIGITAL_BUCKET, DOWNLOAD_PROXY_MAX_BYTES } from "@/lib/store/digital-delivery.server";

export const MAX_PROXY_DOWNLOAD_BYTES = DOWNLOAD_PROXY_MAX_BYTES;
export const PRIVATE_DOWNLOAD_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export type PrivateDownloadAsset = {
  storagePath: string;
  filename: string;
  mime: string;
  bytes: number;
};

const SAFE_MIME = new Set([
  "application/pdf",
  "application/zip",
  "application/octet-stream",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

/** No controls, path separators or header syntax from database metadata. */
export function safeAttachmentFilename(name: string): string {
  const cleaned = String(name ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\\/:"?*<>|]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 140);
  return cleaned || "ILWIR-download";
}

export async function streamPrivateDigitalAsset(asset: PrivateDownloadAsset): Promise<Response> {
  if (
    !asset.storagePath || asset.storagePath.length > 500 ||
    !Number.isSafeInteger(asset.bytes) || asset.bytes < 1 ||
    asset.bytes > MAX_PROXY_DOWNLOAD_BYTES
  ) {
    return Response.json({ error: "asset_unavailable" }, {
      status: 404, headers: PRIVATE_DOWNLOAD_HEADERS,
    });
  }

  // No redirect, public object endpoint, client Authorization or signed URL.
  // Service credential remains within the server-owned storage client.
  const { data, error } = await supabaseAdmin.storage
    .from(DIGITAL_BUCKET)
    .download(asset.storagePath);
  if (error || !data || !(data instanceof Blob)) {
    return Response.json({ error: "asset_unavailable" }, {
      status: 404, headers: PRIVATE_DOWNLOAD_HEADERS,
    });
  }
  if (data.size !== asset.bytes || data.size > MAX_PROXY_DOWNLOAD_BYTES) {
    return Response.json({ error: "asset_changed" }, {
      status: 404, headers: PRIVATE_DOWNLOAD_HEADERS,
    });
  }

  const filename = safeAttachmentFilename(asset.filename);
  const mime = SAFE_MIME.has(asset.mime) ? asset.mime : "application/octet-stream";
  return new Response(data.stream(), {
    status: 200,
    headers: {
      ...PRIVATE_DOWNLOAD_HEADERS,
      "Content-Type": mime,
      "Content-Length": String(data.size),
      "Content-Disposition": "attachment; filename=\"ILWIR-download\"; filename*=UTF-8''" +
        encodeURIComponent(filename),
    },
  });
}
