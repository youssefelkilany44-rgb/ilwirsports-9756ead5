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

/** Allowed image mime types for payment proofs and QR uploads. */
export const ALLOWED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/heic",
  "image/heif",
];

export function isAllowedImage(file: File): boolean {
  // Some browsers/cameras report empty type for HEIC; trust extension as fallback.
  if (file.type && file.type.startsWith("image/")) return true;
  const lower = file.name.toLowerCase();
  return /\.(png|jpe?g|webp|heic|heif)$/.test(lower);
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
