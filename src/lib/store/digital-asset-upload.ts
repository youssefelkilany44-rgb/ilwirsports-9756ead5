/**
 * Spec 015 T021 / FR-C01 — digital asset upload policy (pure, testable).
 *
 * Allow-list + 200 MB cap are enforced in THREE places with the SAME helpers:
 * the admin panel (fast client feedback), `getDigitalAssetUploadUrl` (no signed
 * URL for a rejected file) and `attachProductDigitalAsset` (no row for a
 * rejected file). A rejection is a stable code, never a raw message.
 */

export const DIGITAL_BUCKET = "store-digital";

/** Extension → expected MIME. `.exe` (and everything unlisted) is rejected. */
export const DIGITAL_ASSET_MIMES: Record<string, string> = {
  pdf: "application/pdf",
  zip: "application/zip",
  epub: "application/epub+zip",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
  png: "image/png",
  jpg: "image/jpeg",
};

export const MAX_DIGITAL_ASSET_BYTES = 200 * 1024 * 1024;

export const DIGITAL_ASSET_TYPE_REJECTED = "DIGITAL_ASSET_TYPE_REJECTED";
export const DIGITAL_ASSET_TOO_LARGE = "DIGITAL_ASSET_TOO_LARGE";

export function digitalAssetExt(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot + 1).toLowerCase();
}

/** `accept` attribute for the file input, derived from the allow-list. */
export function digitalAssetAcceptAttr(): string {
  return Object.keys(DIGITAL_ASSET_MIMES)
    .map((ext) => `.${ext}`)
    .join(",");
}

export type DigitalAssetCheck = { ok: true } | { ok: false; code: string; message: string };

export function validateDigitalAssetFile(input: {
  filename: string;
  bytes: number | null | undefined;
}): DigitalAssetCheck {
  const ext = digitalAssetExt(input.filename);
  if (!ext || !(ext in DIGITAL_ASSET_MIMES)) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `File type not allowed for digital products (${ext ? `.${ext}` : "no extension"}). Allowed: pdf, zip, epub, mp4, mp3, png, jpg.`,
    };
  }
  if (typeof input.bytes === "number" && input.bytes > MAX_DIGITAL_ASSET_BYTES) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TOO_LARGE,
      message: `File is larger than the 200 MB digital asset limit.`,
    };
  }
  return { ok: true };
}

/**
 * Object key inside the private bucket. Scoped to the product so an attach
 * call can verify the prefix; random suffix so a re-upload never collides.
 */
export function buildDigitalAssetPath(productId: string, ext: string): string {
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  return `digital/${productId}/${rand}.${safeExt}`;
}

/** The attach call only accepts keys this module minted for this product. */
export function isDigitalAssetPathFor(path: string, productId: string): boolean {
  return path.startsWith(`digital/${productId}/`);
}
