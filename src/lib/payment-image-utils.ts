// Browser-only utilities for payment-proof image handling.
// - sha256OfFile: stable hash for duplicate-receipt detection.
// - decodeQrFromFile: client-side QR decode for host payment-QR uploads.

import jsQR from "jsqr";

/** Compute the SHA-256 hex digest of a File's raw bytes. */
export async function sha256OfFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Allowed image mime types for payment proofs and QR uploads.
 * Image-only: PNG / JPG / JPEG / HEIC — covers Malaysian banking apps,
 * DuitNow, Touch 'n Go, and native iOS camera screenshots. PDFs are
 * explicitly NOT accepted — they slow uploads and rarely come from real
 * mobile payment flows.
 */
export const ALLOWED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/heic",
  "image/heif",
];

/** Human-readable list for upload guidance copy. */
export const ALLOWED_IMAGE_LABEL = "PNG · JPG · JPEG · HEIC";

/** Comma-separated accept attribute for <input type="file"> pickers. */
export const ALLOWED_IMAGE_ACCEPT =
  "image/png,image/jpeg,image/jpg,image/heic,image/heif";

/** Max upload size for receipt screenshots, in bytes. */
export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

export function isAllowedImage(file: File): boolean {
  if (file.type) return ALLOWED_IMAGE_TYPES.includes(file.type);
  // Fallback to extension if browser/camera reports empty type.
  const lower = file.name.toLowerCase();
  return /\.(png|jpe?g|heic|heif)$/.test(lower);
}

/** Returns a friendly rejection reason for a file that failed validation. */
export function describeImageRejection(file: File): string | null {
  if (!isAllowedImage(file)) {
    return `Unsupported format. Please upload a ${ALLOWED_IMAGE_LABEL} screenshot.`;
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    return `Image is ${mb} MB — must be under 8 MB. Try a screenshot at lower quality.`;
  }
  if (file.size < 4 * 1024) {
    return "Image looks too small to be a real receipt. Try the original screenshot.";
  }
  return null;
}

/**
 * Try to decode a QR code from an image File. Returns the payload
 * string when a QR is found, null otherwise. Runs entirely in the browser.
 */
export async function decodeQrFromFile(file: File): Promise<string | null> {
  // HEIC can't be decoded by canvas in most browsers — skip gracefully.
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    return null;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    // Cap working size for speed; QR detection works fine at ~1024px max edge.
    const maxEdge = 1024;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const result = jsQR(imageData.data, w, h, { inversionAttempts: "attemptBoth" });
    return result?.data ?? null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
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
