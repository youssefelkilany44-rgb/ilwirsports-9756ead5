import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult } from "./_admin";
import { uploadPaymentQrForCaller } from "@/lib/payment-qr-verify.server";

/**
 * Spec 017 FR-017-22 — step 2 for PAID sessions: the DuitNow QR.
 * A session with a fee must show players a real payment QR (same rule as the
 * app wizard and the server's assertSessionPayment). This tool reads the QR
 * from the image, validates it (EMVCo TLV + CRC + Malaysia, or a known
 * Malaysian payment link), stores it privately and returns the URL to use.
 */
export default defineTool({
  name: "host_upload_payment_qr",
  title: "Host: add my DuitNow payment QR",
  description:
    "Paid-session payment QR upload. Accept EITHER a hosted HTTPS PNG/JPEG/WebP screenshot (image_url), OR the same image as direct base64 bytes (image_base64), including a data:image/...;base64 URI. Do not invent hosted URLs or insist a user first publishes a personal QR image. Decode the actual QR image locally; only Malaysian supported payment rails that pass verification can become the paid-session payment_qr_url. Never treat OCR guesses or arbitrary personal QR payloads as verified. An unsupported QR gets an actionable explanation. Never echo the base64 image back.",
  inputSchema: {
    image_url: z.string().url().max(2048).optional().describe("Optional HTTPS URL of the QR image; omit when passing base64."),
    image_base64: z.string().max(7_000_000).optional().describe("Optional PNG/JPEG/WebP screenshot as base64 or data:image/...;base64,...; <= 5 MB decoded. Never expose this in tool responses."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ image_url, image_base64 }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    if (Boolean(image_url) === Boolean(image_base64)) return errorResult("Supply exactly one of image_url or image_base64.", "image_source_ambiguous");
    const userId = ctx.getUserId() as string;
    let bytes: Uint8Array | undefined;
    if (image_base64) {
      const source = image_base64.replace(/^data:image\/(?:png|jpeg|webp);base64,/i, "");
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(source)) {
        return errorResult("Image must be an unmodified base64-encoded PNG, JPEG or WebP screenshot.", "image_base64_invalid");
      }
      try {
        const binary = atob(source);
        if (binary.length > 5 * 1024 * 1024) return errorResult("QR image exceeds 5 MB.", "image_too_large");
        bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      } catch {
        return errorResult("Could not decode the base64 image.", "image_base64_invalid");
      }
    }
    const r = await uploadPaymentQrForCaller(image_url ?? null, userId, bytes);
    if (!r.ok) return errorResult(r.reason, r.code);
    return jsonResult(
      {
        verified: true,
        label: r.label,
        merchant_name: r.parsed.kind === "emvco" ? r.parsed.merchantName : null,
        payment_qr_url: r.signedUrl,
        next_step:
          "Tell the user the QR was verified (show the label / merchant name so they can confirm it is THEIR account), then pass payment_qr_url to host_create_session.",
      },
      "payment_qr",
    );
  },
});
