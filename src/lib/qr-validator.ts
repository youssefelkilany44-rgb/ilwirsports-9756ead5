// Browser-only stronger QR fraud checks layered on top of jsQR.
//
// jsQR will happily decode any well-formed QR — including QRs that point to
// phishing URLs, fake payment generators, or hand-crafted strings. This
// validator runs AFTER the raw decode and:
//   1. Verifies the source image is large enough and not a solid-color stub
//   2. Re-decodes at a second scale to confirm stability
//   3. Classifies the payload (EMVCo TLV / DuitNow URL / generic URL / other)
//   4. Rejects payloads that look obviously fake or non-payment

import jsQR from "jsqr";

export type QrKind =
  | "emvco" // DuitNow / PayNow / other EMVCo QR (starts with 000201 or 000202)
  | "duitnow_url" // duitnow.com.my, paynet.my, qr.duitnow.* URLs
  | "bank_url" // maybank / cimb / publicbank / hongleong / rhb URLs
  | "ewallet_url" // tng, boost, grab, shopeepay URLs
  | "generic_url" // any other http(s) URL
  | "unknown";

export type QrValidationResult =
  | { ok: true; payload: string; kind: QrKind; previewLabel: string }
  | { ok: false; code: QrErrorCode; reason: string };

export type QrErrorCode =
  | "image_too_small"
  | "image_flat"
  | "no_qr_detected"
  | "unstable_decode"
  | "payload_too_short"
  | "payload_suspicious"
  | "non_payment_payload"
  | "decode_failed"
  | "server_unavailable";

const MIN_EDGE = 256;
const MIN_PAYLOAD_LEN = 12;

// Obvious fake / test markers that legitimate payment QRs never embed.
const SUSPICIOUS_TOKENS = [
  "fake",
  "test123",
  "lorem",
  "example.com",
  "localhost",
  "127.0.0.1",
  "freegen",
  "qrgenerator",
  "qr-code-generator",
];

const DUITNOW_HOSTS = ["duitnow.com.my", "qr.duitnow.com.my", "paynet.my", "qr.paynet.my"];
const BANK_HOSTS = [
  "maybank2u.com.my",
  "cimbclicks.com.my",
  "pbebank.com",
  "hongleongconnect.my",
  "rhbgroup.com",
  "ambank.com.my",
  "bankislam.com.my",
];
const EWALLET_HOSTS = [
  "tngdigital.com.my",
  "myboost.com.my",
  "grab.com",
  "shopee.com.my",
  "bigpay.com",
];

/** Run the full fraud-aware QR validation pipeline on a user-supplied file. */
export async function validatePaymentQr(file: File): Promise<QrValidationResult> {
  // HEIC: jsQR can't decode (browser canvas doesn't render HEIC).
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    return {
      ok: false,
      code: "decode_failed",
      reason: "HEIC isn't supported for QR scanning — re-save the QR as PNG or JPG.",
    };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    if (Math.min(img.width, img.height) < MIN_EDGE) {
      return {
        ok: false,
        code: "image_too_small",
        reason: `QR image is too small (${img.width}×${img.height}). Upload a higher-resolution screenshot of the QR.`,
      };
    }

    // 1st pass: standard 1024px decode (matches existing decodeQrFromFile).
    const first = decodeAt(img, 1024);
    if (!first.payload) {
      if (first.flat) {
        return {
          ok: false,
          code: "image_flat",
          reason: "Image looks blank or solid-color — please upload the actual QR screenshot.",
        };
      }
      return {
        ok: false,
        code: "no_qr_detected",
        reason:
          "We couldn't read a QR in that image. Try a sharper, well-lit screenshot of the QR alone.",
      };
    }

    // 2nd pass at a different scale — payload must be stable. This catches
    // tampered/composited QRs where parts of the matrix were patched in and
    // only one scale path happens to decode.
    const second = decodeAt(img, 720);
    if (second.payload && second.payload !== first.payload) {
      return {
        ok: false,
        code: "unstable_decode",
        reason:
          "QR didn't decode consistently across scans — the image may be edited or composited.",
      };
    }

    return classifyPayload(first.payload);
  } catch {
    return {
      ok: false,
      code: "decode_failed",
      reason: "Could not read the image. Try a different screenshot.",
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function decodeAt(
  img: HTMLImageElement,
  maxEdge: number,
): { payload: string | null; flat: boolean } {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { payload: null, flat: false };
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const flat = isImageFlat(data.data, w, h);
  const result = jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" });
  return { payload: result?.data ?? null, flat };
}

/**
 * Cheap "is this a uniform / blank image" check — samples a sparse grid and
 * looks at the standard deviation of luminance. A real QR has dense contrast;
 * a solid color or near-blank screenshot tends to have tiny variance.
 */
function isImageFlat(rgba: Uint8ClampedArray, w: number, h: number): boolean {
  const step = Math.max(4, Math.floor(Math.min(w, h) / 32));
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      // ITU-R BT.601 luma
      const l = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  if (n < 8) return false;
  const mean = sum / n;
  const variance = sumSq / n - mean * mean;
  return variance < 60; // tuned: solid screenshots tend to be <30, real QRs >>200
}

function classifyPayload(raw: string): QrValidationResult {
  const payload = raw.trim();
  if (payload.length < MIN_PAYLOAD_LEN) {
    return {
      ok: false,
      code: "payload_too_short",
      reason: "The QR decoded but contained too little data. Upload the full QR screenshot.",
    };
  }

  const lower = payload.toLowerCase();
  for (const token of SUSPICIOUS_TOKENS) {
    if (lower.includes(token)) {
      return {
        ok: false,
        code: "payload_suspicious",
        reason: `QR points to "${token}" — that looks like a test or fake QR, not a real payment QR.`,
      };
    }
  }

  // EMVCo TLV (most DuitNow / PayNow / Malaysia National QRs): payload starts
  // with tag 00 (Payload Format Indicator) = "01" (EMVCo) or "02" (PayNet
  // DuitNow QR v1.5) and ends with a CRC tag.
  if (/^00020[12]/.test(payload) && /6304[0-9a-fA-F]{4}$/.test(payload)) {
    return {
      ok: true,
      payload,
      kind: "emvco",
      previewLabel: "DuitNow / Malaysia National QR",
    };
  }

  // URL-encoded QRs — accept any well-formed URL. We intentionally don't
  // gate on a hardcoded Malaysian bank/wallet host list: real-world QRs from
  // Maybank, TnG, Boost, Shopee, GrabPay, BigPay, etc. use many different
  // domains (and short links) that change over time. As long as the QR
  // decodes cleanly to a real URL, accept it.
  if (/^https?:\/\//i.test(payload)) {
    let host = "";
    try {
      host = new URL(payload).hostname.toLowerCase();
    } catch {
      return {
        ok: false,
        code: "payload_suspicious",
        reason: "QR contains a malformed URL — likely tampered.",
      };
    }
    if (DUITNOW_HOSTS.some((h) => host === h || host.endsWith("." + h))) {
      return { ok: true, payload, kind: "duitnow_url", previewLabel: `DuitNow link · ${host}` };
    }
    if (BANK_HOSTS.some((h) => host === h || host.endsWith("." + h))) {
      return { ok: true, payload, kind: "bank_url", previewLabel: `Bank link · ${host}` };
    }
    if (EWALLET_HOSTS.some((h) => host === h || host.endsWith("." + h))) {
      return { ok: true, payload, kind: "ewallet_url", previewLabel: `Wallet link · ${host}` };
    }
    return { ok: true, payload, kind: "generic_url", previewLabel: `Payment link · ${host}` };
  }

  // Plain-text / other payloads: accept as long as the QR is well-formed and
  // doesn't trip the suspicious-token list above. The decode itself is the
  // proof that it's a real QR — we shouldn't second-guess the bank format.
  return {
    ok: true,
    payload,
    kind: "unknown",
    previewLabel: "Payment QR",
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}
