import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  DIGITAL_ASSET_MIMES, digitalAssetExt, validateDigitalAssetFile,
  verifyDigitalAssetMagicBytes,
} from "@/lib/store/digital-asset-upload";

export const MAX_INLINE_DIGITAL_BYTES = 4 * 1024 * 1024;
export type InlineDigitalAsset =
  | { ok: true; bytes: Buffer; ext: string; mime: string; sha256: string }
  | { ok: false; code: string; message: string };

/** Small direct MCP uploads avoid a separate Google Drive or HTTP fetching service.
 * Files above this limit must use the existing private signed-upload grant.
 * Strict canonical Base64 blocks quietly truncated/corrupt tool arguments.
 */
export function decodeInlineDigitalAsset(
  filename: string, base64: string, expectedSha256?: string,
): InlineDigitalAsset {
  const ext = digitalAssetExt(filename);
  const policy = validateDigitalAssetFile({ filename, bytes: null });
  if (!policy.ok) return policy;
  if (base64.length > Math.ceil(MAX_INLINE_DIGITAL_BYTES / 3) * 4 + 4) {
    return { ok: false, code: "inline_too_large", message: "Inline MCP upload exceeds 4 MiB; use the private signed-upload grant." };
  }
  if (!base64 || base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    return { ok: false, code: "invalid_base64", message: "Provide the canonical Base64 bytes of one complete file, not a URL or data URI." };
  }
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_INLINE_DIGITAL_BYTES) {
    return { ok: false, code: "inline_too_large", message: "Inline MCP upload exceeds 4 MiB; use the private signed-upload grant." };
  }
  if (bytes.length === 0 || bytes.toString("base64") !== base64) {
    return { ok: false, code: "invalid_file", message: "File payload is empty or corrupted." };
  }
  const magic = verifyDigitalAssetMagicBytes(ext, bytes.subarray(0, 512));
  if (!magic.ok) return magic;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (expectedSha256 && expectedSha256.toLowerCase() !== sha256) {
    return { ok: false, code: "checksum_mismatch", message: "SHA-256 mismatch; no file was uploaded." };
  }
  return { ok: true, bytes, ext, mime: DIGITAL_ASSET_MIMES[ext], sha256 };
}
