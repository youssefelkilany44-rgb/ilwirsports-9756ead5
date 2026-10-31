/**
 * Spec 015 T021 / FR-C01 — digital asset upload policy (pure, testable).
 *
 * Allow-list + 200 MB cap are enforced in THREE places with the SAME helpers:
 * the admin panel (fast client feedback), `getDigitalAssetUploadUrl` (no signed
 * URL for a rejected file) and `attachProductDigitalAsset` (no row for a
 * rejected file). A rejection is a stable code, never a raw message.
 */

export const DIGITAL_BUCKET = "store-digital";

/** Extension → expected MIME (A1 §5 allow-list). `.exe/.apk/.js/.html/.svg/.php` and everything unlisted are rejected. */
export const DIGITAL_ASSET_MIMES: Record<string, string> = {
  pdf: "application/pdf",
  epub: "application/epub+zip",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  zip: "application/zip",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  mp4: "video/mp4",
  mov: "video/quicktime",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  psd: "image/vnd.adobe.photoshop",
  ai: "application/postscript",
  otf: "font/otf",
  ttf: "font/ttf",
  woff2: "font/woff2",
  xmp: "application/rdf+xml",
};

export type DigitalProductSubtype =
  | "pdf"
  | "ebook"
  | "photo"
  | "photo_pack"
  | "audio"
  | "video"
  | "template"
  | "font"
  | "preset"
  | "link"
  | "license_code"
  | "bundle";

/** Maps an allow-listed file extension to `products.metadata.digital_type` (A1 §5). */
export function inferDigitalTypeFromExt(ext: string): DigitalProductSubtype {
  const clean = ext.trim().toLowerCase().replace(/^\./, "");
  switch (clean) {
    case "pdf":
      return "pdf";
    case "epub":
      return "ebook";
    case "jpg":
    case "jpeg":
    case "png":
    case "webp":
      return "photo";
    case "mp3":
    case "m4a":
    case "wav":
      return "audio";
    case "mp4":
    case "mov":
      return "video";
    case "docx":
    case "xlsx":
    case "pptx":
    case "csv":
    case "psd":
    case "ai":
      return "template";
    case "otf":
    case "ttf":
    case "woff2":
      return "font";
    case "xmp":
      return "preset";
    case "zip":
    default:
      return "bundle";
  }
}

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
      message: `[file_type_not_allowed] File type not allowed for digital products (${ext ? `.${ext}` : "no extension"}). Allowed: ${Object.keys(DIGITAL_ASSET_MIMES).join(", ")}.`,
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

function startsWithBytes(buf: Uint8Array, sig: number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i += 1) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

/**
 * Magic-byte sniff (A1 §5 / T105): verifies header bytes match the declared extension
 * and unconditionally blocks disguised executables/scripts (PE/MZ, ELF, Mach-O, HTML/SVG/JS/PHP/shell).
 */
export function verifyDigitalAssetMagicBytes(extInput: string, header: Uint8Array): DigitalAssetCheck {
  const ext = extInput.trim().toLowerCase().replace(/^\./, "");
  if (!(ext in DIGITAL_ASSET_MIMES)) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `[file_type_not_allowed] Extension .${ext || "unknown"} is not allowed — upload a supported digital file.`,
    };
  }
  if (header.byteLength < 4) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `[file_type_not_allowed] File is empty or truncated — upload a complete .${ext} file.`,
    };
  }

  // Disguised binary executable checks: MZ (DOS/PE), ELF, Mach-O, Dalvik DEX
  if (
    startsWithBytes(header, [0x4d, 0x5a]) ||
    startsWithBytes(header, [0x7f, 0x45, 0x4c, 0x46]) ||
    startsWithBytes(header, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(header, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(header, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(header, [0xca, 0xfe, 0xba, 0xbe]) ||
    startsWithBytes(header, [0x64, 0x65, 0x78, 0x0a])
  ) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `[file_type_not_allowed] Executable binary signature detected — executables are never permitted.`,
    };
  }

  // Disguised script/markup checks on leading text
  const sampleText = new TextDecoder("utf-8", { fatal: false })
    .decode(header.subarray(0, Math.min(header.byteLength, 256)))
    .trimStart()
    .toLowerCase();
  if (
    sampleText.startsWith("#!") ||
    sampleText.startsWith("<!doctype html") ||
    sampleText.startsWith("<html") ||
    sampleText.startsWith("<script") ||
    sampleText.startsWith("<?php") ||
    (ext !== "xmp" && (sampleText.startsWith("<svg") || sampleText.includes("<svg")))
  ) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `[file_type_not_allowed] Executable script or HTML/SVG markup detected — upload a valid .${ext} asset.`,
    };
  }

  const isZipContainer =
    startsWithBytes(header, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(header, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWithBytes(header, [0x50, 0x4b, 0x07, 0x08]);
  const isFtypBox = startsWithBytes(header, [0x66, 0x74, 0x79, 0x70], 4);
  const isPdfHeader = startsWithBytes(header, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-

  let matches = false;
  switch (ext) {
    case "pdf":
      matches = isPdfHeader;
      break;
    case "png":
      matches = startsWithBytes(header, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      break;
    case "jpg":
    case "jpeg":
      matches = startsWithBytes(header, [0xff, 0xd8, 0xff]);
      break;
    case "webp":
      matches = startsWithBytes(header, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(header, [0x57, 0x45, 0x42, 0x50], 8);
      break;
    case "zip":
    case "epub":
    case "docx":
    case "xlsx":
    case "pptx":
      matches = isZipContainer;
      break;
    case "mp3":
      matches =
        startsWithBytes(header, [0x49, 0x44, 0x33]) || // ID3
        (header[0] === 0xff && (header[1] & 0xe0) === 0xe0);
      break;
    case "wav":
      matches = startsWithBytes(header, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(header, [0x57, 0x41, 0x56, 0x45], 8);
      break;
    case "m4a":
    case "mp4":
    case "mov":
      matches = isFtypBox || startsWithBytes(header, [0x6d, 0x6f, 0x6f, 0x76], 4) || startsWithBytes(header, [0x6d, 0x64, 0x61, 0x74], 4);
      break;
    case "psd":
      matches = startsWithBytes(header, [0x38, 0x42, 0x50, 0x53]); // 8BPS
      break;
    case "ai":
      matches = isPdfHeader || startsWithBytes(header, [0x25, 0x21, 0x50, 0x53]); // %PDF- or %!PS
      break;
    case "otf":
      matches = startsWithBytes(header, [0x4f, 0x54, 0x54, 0x4f]); // OTTO
      break;
    case "ttf":
      matches = startsWithBytes(header, [0x00, 0x01, 0x00, 0x00]) || startsWithBytes(header, [0x74, 0x72, 0x75, 0x65]);
      break;
    case "woff2":
      matches = startsWithBytes(header, [0x77, 0x4f, 0x46, 0x32]); // wOF2
      break;
    case "xmp":
      matches = sampleText.startsWith("<?xpacket") || sampleText.startsWith("<?xml") || sampleText.startsWith("<x:xmpmeta");
      break;
    case "csv":
      // Reject binary NUL bytes in CSV text files
      matches = !header.subarray(0, Math.min(header.byteLength, 256)).includes(0x00);
      break;
    default:
      matches = false;
  }

  if (!matches) {
    return {
      ok: false,
      code: DIGITAL_ASSET_TYPE_REJECTED,
      message: `[file_type_not_allowed] File magic bytes do not match declared .${ext} extension — upload a genuine .${ext} file.`,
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
