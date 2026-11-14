/**
 * Host-only QR preflight errors. These messages never echo private bank QR
 * contents or Supabase storage errors. Storage/service failures must never be
 * misrepresented as a blurry photograph.
 */
export type SplitQrFailureCategory = "service" | "image" | "owner" | "payload";
export function splitQrPreflightFeedback(code: string | null | undefined): {
  category: SplitQrFailureCategory;
  message: string;
  shouldKeepUpload: boolean;
} {
  switch (code) {
    case "SPLIT_HALVES_QR_STORAGE_UNAVAILABLE":
      return {
        category: "service",
        message: "The server could not access your saved QR right now. Keep your image and tap Retry check — no new upload is needed.",
        shouldKeepUpload: true,
      };
    case "SPLIT_HALVES_QR_SERVER_UNAVAILABLE":
      return {
        category: "service",
        message: "Our QR verification service is temporarily unavailable. Your image has been kept. Tap Retry check.",
        shouldKeepUpload: true,
      };
    case "SPLIT_HALVES_QR_IMAGE_TOO_LARGE":
      return {
        category: "image",
        message: "The saved image exceeds the server limit. Please upload a smaller PNG or JPEG QR screenshot.",
        shouldKeepUpload: false,
      };
    case "SPLIT_HALVES_QR_NOT_REUSABLE":
      return {
        category: "payload",
        message: "This QR does not qualify as a reusable static Malaysian DuitNow QR without an embedded payment amount.",
        shouldKeepUpload: false,
      };
    case "SPLIT_HALVES_QR_UNTRUSTED":
      return {
        category: "owner",
        message: "This QR belongs to a different account or uses an unrecognized upload path. Select a QR from your own account.",
        shouldKeepUpload: false,
      };
    case "SPLIT_HALVES_QR_UNREADABLE":
      return {
        category: "image",
        message: "The saved image pixels do not contain a QR the server can decode. Replace it with a clear, uncropped PNG or JPG screenshot.",
        shouldKeepUpload: false,
      };
    default:
      return {
        category: "service",
        message: "QR verification could not finish. Your session was not created. Keep your QR and retry the check.",
        shouldKeepUpload: true,
      };
  }
}
