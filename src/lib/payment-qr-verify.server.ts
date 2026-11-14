/**
 * Spec 017 FR-017-22 — server-side payment-QR verification for the MCP
 * connector (and any server caller). Server-only.
 *
 * Pipeline:
 *   1. Fetch the image through the SSRF guard (8 MB cap).
 *   2. PNG / JPEG / WebP → decode pixels with the existing Photon WASM image
 *      decoder, then read the QR locally with jsQR. Other formats are refused.
 *      The old vision-model fallback is not called because its transcription
 *      was always rejected anyway (see below).
 *   3. STRICTLY validate the decoded text with parsePaymentQrPayload — EMVCo
 *      TLV + CRC-16 + country, or a known Malaysian payment link. The vision
 *      model only transcribes; it never decides validity. Spec 018
 *      FR-018-06 (D-216/D-136): a vision-only transcription is a GUESS and is
 *      never accepted as a decoded QR — it fails with `qr_unreadable`.
 *   4. Store the image in the private `manual-payments` bucket (same bucket
 *      the app wizard and updateSessionPaymentQr require) and return a
 *      long-lived signed URL.
 */
import { assertSafeUrl } from "@/lib/ssrf-guard.server";
import {
  cancelResponseBodyQuietly,
  readCappedResponseBody,
  ResponseBodyTooLargeError,
} from "@/lib/capped-response-body.server";
import { parsePaymentQrPayload, type ParsedPaymentQr } from "@/lib/payment-qr-payload";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_STORE_QR_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_IMAGE_SIDE = 8192;
// Photon holds decoded pixels in WASM; get_raw_pixels adds a wasm Vec and a JS
// copy, so the 4 MP cap bounds these full RGBA buffers to about 48 MiB total.
const MAX_IMAGE_PIXELS = 4 * 1024 * 1024;
const MAX_HEADER_SEGMENTS = 2048;

type PaymentQrImageFormat = "png" | "jpeg" | "webp";

function imageFormat(bytes: Uint8Array): PaymentQrImageFormat | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "webp";
  return null;
}

function mimeFor(format: PaymentQrImageFormat): string {
  return format === "jpeg" ? "image/jpeg" : `image/${format}`;
}

type ImageDimensions = { width: number; height: number };
const DIMENSION_LIMIT_REASON =
  "Image dimensions exceed the QR verification limit (4 megapixels or 8192 pixels per side) — crop the QR and try again.";

class PaymentQrImageTooLargeError extends Error {
  constructor() {
    super(DIMENSION_LIMIT_REASON);
    this.name = "PaymentQrImageTooLargeError";
  }
}
class PaymentQrDecoderUnavailableError extends Error {
  constructor() {
    super("Payment QR image decoder unavailable");
    this.name = "PaymentQrDecoderUnavailableError";
  }
}

function pngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 33 || bytes[8] !== 0 || bytes[9] !== 0 || bytes[10] !== 0 || bytes[11] !== 13 ||
      bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
}

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function jpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  let segments = 0;
  while (offset < bytes.length && segments++ < MAX_HEADER_SEGMENTS) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset++];
    if (marker === 0x00) return null;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xd8) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (segmentLength < 8) return null;
      const componentCount = bytes[offset + 7];
      if (componentCount === 0 || segmentLength < 8 + componentCount * 3) return null;
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6],
      };
    }
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffSize = view.getUint32(4, true);
  const riffEnd = riffSize + 8;
  if (riffSize < 12 || riffEnd > bytes.length ||
      bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50) return null;

  let offset = 12;
  let chunks = 0;
  while (offset + 8 <= riffEnd && chunks++ < MAX_HEADER_SEGMENTS) {
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkSize;
    const paddedEnd = payloadEnd + (chunkSize & 1);
    if (payloadEnd > riffEnd || paddedEnd > riffEnd) return null;
    const a = bytes[offset];
    const b = bytes[offset + 1];
    const c = bytes[offset + 2];
    const d = bytes[offset + 3];

    if (a === 0x56 && b === 0x50 && c === 0x38 && d === 0x58) { // VP8X
      if (chunkSize < 10 || (bytes[payloadStart] & 0x02) !== 0) return null; // reject animation
      const width = 1 + bytes[payloadStart + 4] + (bytes[payloadStart + 5] << 8) + (bytes[payloadStart + 6] << 16);
      const height = 1 + bytes[payloadStart + 7] + (bytes[payloadStart + 8] << 8) + (bytes[payloadStart + 9] << 16);
      return { width, height };
    }
    if (a === 0x56 && b === 0x50 && c === 0x38 && d === 0x20) { // VP8 lossy frame
      if (chunkSize < 10 || bytes[payloadStart + 3] !== 0x9d ||
          bytes[payloadStart + 4] !== 0x01 || bytes[payloadStart + 5] !== 0x2a) return null;
      return {
        width: view.getUint16(payloadStart + 6, true) & 0x3fff,
        height: view.getUint16(payloadStart + 8, true) & 0x3fff,
      };
    }
    if (a === 0x56 && b === 0x50 && c === 0x38 && d === 0x4c) { // VP8L lossless frame
      if (chunkSize < 5 || bytes[payloadStart] !== 0x2f) return null;
      const b1 = bytes[payloadStart + 1];
      const b2 = bytes[payloadStart + 2];
      const b3 = bytes[payloadStart + 3];
      const b4 = bytes[payloadStart + 4];
      return {
        width: 1 + (((b2 & 0x3f) << 8) | b1),
        height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
      };
    }
    offset = paddedEnd;
  }
  return null;
}

function imageDimensions(format: PaymentQrImageFormat, bytes: Uint8Array): ImageDimensions | null {
  const dimensions = format === "png"
    ? pngDimensions(bytes)
    : format === "jpeg"
      ? jpegDimensions(bytes)
      : webpDimensions(bytes);
  return dimensions;
}

function assertImageDimensionsWithinLimits(dimensions: ImageDimensions): void {
  if (dimensions.width <= 0 || dimensions.height <= 0 ||
      dimensions.width > MAX_IMAGE_SIDE || dimensions.height > MAX_IMAGE_SIDE ||
      dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) {
    throw new PaymentQrImageTooLargeError();
  }
}

type DecodedQrImage = { format: PaymentQrImageFormat; raw: string | null };

/**
 * R94: the host wizard stores a normalized PNG. Decode those bytes with a
 * self-contained JS PNG decoder rather than the Photon WASM asset loader.
 * That loader depends on an external runtime asset which need not be
 * available in every Cloudflare server-function context. jsQR still reads
 * actual decoded pixels, and parsePaymentQrPayload still strictly validates
 * the DuitNow rail. This never trusts a client "verified" bit.
 */
async function decodePngQr(bytes: Uint8Array, expected: ImageDimensions): Promise<DecodedQrImage> {
  const imports = await Promise.all([
    import("fast-png"),
    import("jsqr"),
  ]).catch(() => { throw new PaymentQrDecoderUnavailableError(); });
  const [{ decode }, jsQrModule] = imports;
  const image = decode(bytes);
  if (image.width !== expected.width || image.height !== expected.height ||
      ![1, 2, 3, 4].includes(image.channels) || ![8, 16].includes(image.depth) ||
      image.data.length !== expected.width * expected.height * image.channels) {
    throw new Error("invalid PNG pixel shape");
  }
  const rgba = new Uint8ClampedArray(expected.width * expected.height * 4);
  const sample = (n: number) => image.depth === 16 ? Number(image.data[n]) >>> 8 : Number(image.data[n]);
  for (let i = 0; i < expected.width * expected.height; i++) {
    const src = i * image.channels;
    const dest = i * 4;
    if (image.channels <= 2) {
      const gray = sample(src);
      rgba[dest] = gray;
      rgba[dest + 1] = gray;
      rgba[dest + 2] = gray;
      rgba[dest + 3] = image.channels === 2 ? sample(src + 1) : 255;
    } else {
      rgba[dest] = sample(src);
      rgba[dest + 1] = sample(src + 1);
      rgba[dest + 2] = sample(src + 2);
      rgba[dest + 3] = image.channels === 4 ? sample(src + 3) : 255;
    }
  }
  return {
    format: "png",
    raw: jsQrModule.default(rgba, expected.width, expected.height, {
      inversionAttempts: "attemptBoth",
    })?.data ?? null,
  };
}

async function decodeQrImage(bytes: Uint8Array): Promise<DecodedQrImage | null> {
  const format = imageFormat(bytes);
  if (!format) return null;
  const dimensions = imageDimensions(format, bytes);
  if (!dimensions) return null;
  assertImageDimensionsWithinLimits(dimensions);
  if (format === "png") return decodePngQr(bytes, dimensions);

  const [{ PhotonImage }, { ensurePhotonRuntime }, jsQrModule] = await Promise.all([
    import("@cf-wasm/photon/others"),
    import("@/lib/photon-runtime.server"),
    import("jsqr"),
  ]);
  await ensurePhotonRuntime();

  const image = PhotonImage.new_from_byteslice(bytes);
  try {
    const width = image.get_width();
    const height = image.get_height();
    const pixels = image.get_raw_pixels();
    if (width <= 0 || height <= 0 || pixels.byteLength !== width * height * 4) {
      throw new Error("decoded image did not contain RGBA pixels");
    }
    const rgba = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    const hit = jsQrModule.default(rgba, width, height, { inversionAttempts: "attemptBoth" });
    return { format, raw: hit?.data ?? null };
  } finally {
    image.free();
  }
}

export type VerifiedPaymentQr = {
  ok: true;
  signedUrl: string;
  storagePath: string;
  decodedBy: "jsqr" | "vision";
  parsed: Extract<ParsedPaymentQr, { ok: true }>;
  label: string;
};
export type PaymentQrFailure = { ok: false; code: string; reason: string };

/** Store QR writers require an explicit Malaysian country and MYR when supplied. */
export function isMalaysiaMyrEmvQr(
  parsed: Extract<ParsedPaymentQr, { ok: true }>,
): parsed is Extract<ParsedPaymentQr, { ok: true; kind: "emvco" }> {
  return parsed.kind === "emvco" && parsed.countryCode === "MY" &&
    (parsed.currencyNumeric === null || parsed.currencyNumeric === "458");
}

async function fetchBytes(startUrl: string): Promise<{ bytes: Uint8Array; format: PaymentQrImageFormat }> {
  const ctrl = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      ctrl.abort();
      reject(new Error("image fetch timed out"));
    }, FETCH_TIMEOUT_MS);
  });

  const fetchRedirectChain = async () => {
    let url = startUrl;
    let redirects = 0;
    while (true) {
      await assertSafeUrl(url);
      const res = await fetch(url, { signal: ctrl.signal, redirect: "manual", headers: { Accept: "image/*" } });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        await cancelResponseBodyQuietly(res.body);
        if (!next) throw new Error("redirect without location");
        if (redirects >= MAX_REDIRECTS) throw new Error("too many image redirects (max 5)");
        url = new URL(next, url).toString();
        redirects++;
        continue;
      }
      if (!res.ok) {
        await cancelResponseBodyQuietly(res.body);
        throw new Error(`image fetch ${res.status}`);
      }
      let bytes: Uint8Array;
      try {
        bytes = await readCappedResponseBody(res, MAX_BYTES);
      } catch (error) {
        if (error instanceof ResponseBodyTooLargeError) throw new Error("image too large (max 8 MB)");
        throw error;
      }
      const format = imageFormat(bytes);
      if (!format) throw new Error("unsupported image format (PNG, JPEG, or WebP required)");
      return { bytes, format };
    }
  };

  try {
    return await Promise.race([fetchRedirectChain(), timeout]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    ctrl.abort();
  }
}

function labelFor(p: Extract<ParsedPaymentQr, { ok: true }>): string {
  if (p.kind === "payment_url") return `Payment link · ${p.host}`;
  const who = p.merchantName ? ` · ${p.merchantName}` : "";
  return `${p.isDuitNow ? "DuitNow QR" : "Malaysia National QR"}${who}`;
}

/**
 * Spec 018 FR-018-06 (D-216/D-136) — a vision-model transcription is NEVER
 * proof of a decoded QR. The model has been observed to invent plausible hosts
 * (maps.google.com, qrs.ly, arweave.net) for images it cannot actually read,
 * including images on the app's own storage. Only a local jsQR decode counts.
 * When the only "read" came from the vision fallback, refuse with a clear,
 * actionable error instead of trusting the guess.
 */
export function rejectVisionOnly(
  decodedBy: "jsqr" | "vision",
  raw: string | null,
): { ok: false; code: "qr_not_found" | "qr_unreadable"; reason: string } | null {
  if (!raw) {
    return {
      ok: false,
      code: "qr_not_found",
      reason: "No readable QR code was found in that image. Send a clear, uncropped screenshot of your DuitNow QR.",
    };
  }
  if (decodedBy === "vision") {
    return {
      ok: false,
      code: "qr_unreadable",
      reason: "We couldn't decode the QR in that image. Upload a sharper, cropped photo of just the QR.",
    };
  }
  return null;
}

export async function verifyAndStorePaymentQr(args: {
  imageUrl?: string | null;
  /** Direct bytes from the MCP caller; same validation/storage as HTTPS image URLs. */
  imageBytes?: Uint8Array;
  ownerUserId: string;
  supabaseAdmin: any;
}): Promise<VerifiedPaymentQr | PaymentQrFailure> {
  let img: { bytes: Uint8Array; format: PaymentQrImageFormat };
  try {
    if (args.imageBytes) {
      if (args.imageBytes.byteLength > MAX_STORE_QR_BYTES) return { ok: false, code: "image_too_large", reason: "QR image exceeds 5 MB." };
      const format = imageFormat(args.imageBytes);
      if (!format) return { ok: false, code: "qr_unreadable", reason: "Upload a PNG, JPEG or WebP QR screenshot." };
      img = { bytes: args.imageBytes, format };
    } else if (args.imageUrl) {
      img = await fetchBytes(args.imageUrl);
    } else {
      return { ok: false, code: "image_missing", reason: "Provide an HTTPS QR image URL or base64 screenshot." };
    }
  } catch (e) {
    return { ok: false, code: "image_unreachable", reason: `Could not fetch the QR image: ${e instanceof Error ? e.message : "error"}` };
  }

  let raw: string | null;
  // Only a local jsQR decode counts (FR-018-06). The vision-model fallback
  // used to run here, but its answer was ALWAYS rejected by rejectVisionOnly —
  // a paid, slow model call whose result could never be used. Skip it.
  const decodedBy: "jsqr" | "vision" = "jsqr";
  try {
    const decoded = await decodeQrImage(img.bytes);
    if (!decoded) {
      return {
        ok: false,
        code: "qr_unreadable",
        reason: "We can only verify a QR from a PNG, JPEG, or WebP image. Send a clear screenshot of just your payment QR.",
      };
    }
    raw = decoded.raw;
  } catch (e) {
    if (e instanceof PaymentQrImageTooLargeError) {
      return { ok: false, code: "image_too_large", reason: DIMENSION_LIMIT_REASON };
    }
    return {
      ok: false,
      code: "qr_unreadable",
      reason: "We couldn't decode the QR image. Send a valid PNG, JPEG, or WebP screenshot of just your payment QR.",
    };
  }
  const rejected = rejectVisionOnly(decodedBy, raw);
  if (rejected) return rejected;
  const parsed = parsePaymentQrPayload(raw);
  if (!parsed.ok) return { ok: false, code: parsed.code, reason: parsed.reason };

  const ext = img.format === "jpeg" ? "jpg" : img.format;
  const path = `${args.ownerUserId}/qr-mcp-${Date.now()}.${ext}`;
  const up = await args.supabaseAdmin.storage
    .from("manual-payments")
    .upload(path, img.bytes, { contentType: mimeFor(img.format), upsert: false });
  if (up.error) return { ok: false, code: "storage_failed", reason: `Could not store the QR: ${up.error.message}` };
  const { data: signed } = await args.supabaseAdmin.storage
    .from("manual-payments")
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
  if (!signed?.signedUrl) return { ok: false, code: "storage_failed", reason: "Could not sign the stored QR." };

  return { ok: true, signedUrl: signed.signedUrl, storagePath: path, decodedBy, parsed, label: labelFor(parsed) };
}

export async function verifyPaymentQrBytes(
  bytes: Uint8Array,
): Promise<
  | { ok: true; format: PaymentQrImageFormat; raw: string; parsed: Extract<ParsedPaymentQr, { ok: true }>; label: string }
  | PaymentQrFailure
> {
  if (bytes.byteLength > MAX_STORE_QR_BYTES) {
    return {
      ok: false,
      code: "image_too_large",
      reason: "Image exceeds the 5 MB size limit — upload a smaller QR image.",
    };
  }
  const format = imageFormat(bytes);
  if (!format) {
    return {
      ok: false,
      code: "qr_unreadable",
      reason: "We can only verify a QR from a PNG, JPEG, or WebP image. Send a clear screenshot of just your DuitNow QR.",
    };
  }
  let raw: string | null;
  try {
    const decoded = await decodeQrImage(bytes);
    if (!decoded) {
      return { ok: false, code: "qr_unreadable", reason: "The QR image format could not be identified." };
    }
    raw = decoded.raw;
  } catch (error) {
    if (error instanceof PaymentQrImageTooLargeError) {
      return { ok: false, code: "image_too_large", reason: DIMENSION_LIMIT_REASON };
    }
    if (error instanceof PaymentQrDecoderUnavailableError) {
      return {
        ok: false,
        code: "decoder_unavailable",
        reason: "QR verification is temporarily unavailable. Retry without replacing the saved image.",
      };
    }
    return {
      ok: false,
      code: "qr_unreadable",
      reason: "We couldn't decode the QR image. Send a valid PNG, JPEG, or WebP screenshot.",
    };
  }
  const rejected = rejectVisionOnly("jsqr", raw);
  if (rejected || !raw) {
    return rejected ?? { ok: false, code: "qr_not_found", reason: "No readable QR code was found in that image." };
  }
  const parsed = parsePaymentQrPayload(raw);
  if (!parsed.ok) return { ok: false, code: parsed.code, reason: parsed.reason };
  return { ok: true, format, raw, parsed, label: labelFor(parsed) };
}


/**
 * MCP entry: verify + store under the caller's own folder and audit. The
 * service client is used ONLY for the private manual-payments bucket path
 * `<callerUserId>/…` and the audit row — never for any other user's data.
 */
export async function uploadPaymentQrForCaller(imageUrl: string | null, callerUserId: string, imageBytes?: Uint8Array) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await verifyAndStorePaymentQr({ imageUrl, imageBytes, ownerUserId: callerUserId, supabaseAdmin });
  if (r.ok) {
    try {
      await (supabaseAdmin as any).from("store_audit_log").insert({
        actor: callerUserId,
        action: "mcp.host_upload_payment_qr",
        entity: "manual-payments",
        entity_id: null,
        after: { via: "mcp", path: r.storagePath, decoded_by: r.decodedBy, kind: r.parsed.kind },
      });
    } catch {
      /* audit best-effort */
    }
  }
  return r;
}
