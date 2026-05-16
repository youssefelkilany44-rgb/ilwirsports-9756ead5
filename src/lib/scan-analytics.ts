/**
 * Privacy-safe scan analytics helpers.
 *
 * We deliberately store ONLY:
 *  - outcome (success / low_confidence / rejected / failed / unreadable)
 *  - confidence score (0..1) when known
 *  - error_code (short machine-readable code, no free text)
 *  - missing fields (amount / receiver / txn_id) — no values
 *  - device class (mobile/tablet/desktop) + os family (no raw UA)
 *  - image source (camera/gallery/screenshot/file)
 *
 * We never send: the image, OCR text, account numbers, names, file names,
 * user IDs, IPs, or raw user-agent strings.
 */

import { logScanAnalytics } from "@/lib/payments-flow.functions";

export type ScanKind = "receipt_ocr" | "host_qr" | "participant_qr";
export type ScanOutcome =
  | "success"
  | "low_confidence"
  | "rejected"
  | "failed"
  | "unreadable";
export type ImageSource = "camera" | "gallery" | "screenshot" | "file" | "unknown";

export function getDeviceClass(): {
  device_type: "mobile" | "tablet" | "desktop" | "unknown";
  os_family: "ios" | "android" | "macos" | "windows" | "linux" | "other" | "unknown";
} {
  if (typeof navigator === "undefined") {
    return { device_type: "unknown", os_family: "unknown" };
  }
  const ua = navigator.userAgent || "";
  const lower = ua.toLowerCase();

  let os_family: ReturnType<typeof getDeviceClass>["os_family"] = "unknown";
  if (/iphone|ipad|ipod/.test(lower)) os_family = "ios";
  else if (/android/.test(lower)) os_family = "android";
  else if (/mac os x|macintosh/.test(lower)) os_family = "macos";
  else if (/windows/.test(lower)) os_family = "windows";
  else if (/linux/.test(lower)) os_family = "linux";
  else os_family = "other";

  let device_type: ReturnType<typeof getDeviceClass>["device_type"] = "desktop";
  if (/ipad|tablet/.test(lower)) device_type = "tablet";
  else if (/mobi|iphone|ipod|android.*mobile/.test(lower)) device_type = "mobile";
  else if (os_family === "android") device_type = "mobile";

  return { device_type, os_family };
}

/**
 * Infer how the user provided the image. We can only guess — never inspect
 * file contents for privacy. Heuristics:
 *  - If the input element used `capture="environment"`, treat as camera.
 *  - Mobile + JPEG / HEIC + large size → likely gallery photo.
 *  - PNG and naming hints we deliberately ignore (we don't read file names).
 */
export function inferImageSource(opts: {
  file?: File | null;
  capture?: boolean;
}): ImageSource {
  if (opts.capture) return "camera";
  const f = opts.file;
  if (!f) return "unknown";
  const type = (f.type || "").toLowerCase();
  if (!type.startsWith("image/")) return "file";
  if (type === "image/png") return "screenshot";
  if (type === "image/jpeg" || type === "image/heic" || type === "image/webp") {
    return "gallery";
  }
  return "file";
}

/** Fire-and-forget analytics ping — never throws into the caller. */
export async function reportScanAnalytics(input: {
  session_id?: string | null;
  payment_id?: string | null;
  scan_kind: ScanKind;
  outcome: ScanOutcome;
  error_code?: string | null;
  confidence?: number | null;
  missing_fields?: string[] | null;
  image_source?: ImageSource;
}) {
  try {
    const device = getDeviceClass();
    await logScanAnalytics({
      data: {
        session_id: input.session_id ?? null,
        payment_id: input.payment_id ?? null,
        scan_kind: input.scan_kind,
        outcome: input.outcome,
        error_code: input.error_code ?? null,
        confidence: input.confidence ?? null,
        missing_fields: input.missing_fields ?? null,
        image_source: input.image_source ?? "unknown",
        device_type: device.device_type,
        os_family: device.os_family,
      },
    });
  } catch {
    // Analytics must never break the payment flow.
  }
}
