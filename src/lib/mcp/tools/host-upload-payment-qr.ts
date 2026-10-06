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
    "Required for PAID sessions (fee > 0). Give the URL of the host's DuitNow / bank QR image (a screenshot the user uploaded or shared). The QR is read and verified (checksum, Malaysia, real payment provider), stored privately, and a payment_qr_url is returned to pass to host_create_session or host_set_payment_qr. If verification fails, tell the user the exact reason and ask for a clear, uncropped screenshot of their DuitNow QR — never skip this step for a paid session.",
  inputSchema: {
    image_url: z.string().url().max(2048).describe("https URL of the QR image."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ image_url }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const userId = ctx.getUserId() as string;
    const r = await uploadPaymentQrForCaller(image_url, userId);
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
