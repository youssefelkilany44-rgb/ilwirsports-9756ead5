import {
  STATIC_PDF_LIMITS,
  STATIC_PDF_PROFILE,
  rejectStaticPdf,
  staticPdfReceiptSchema,
  type StaticPdfReceipt,
} from "./media-pdf-profile";
import { inspectStaticPdf } from "./media-pdf";

export type ProcessedStaticPublicPdf = {
  /** The exact isolated bytes that were inspected and hashed. */
  bytes: Uint8Array;
  receipt: StaticPdfReceipt;
};

/**
 * A source-only processor for an explicitly limited public-document profile.
 * No storage, URL fetch, publication, entitlement or customer-original access.
 * Existing PDF ingestion remains disabled. A future caller must independently
 * authorize public publication and persist these exact returned bytes.
 *
 * There is deliberately no decompressor, native canvas, PDF.js or executable
 * document feature in this Workers-compatible production path.
 */
export async function processStaticPublicPdf(input: Uint8Array): Promise<ProcessedStaticPublicPdf> {
  if (
    !(input instanceof Uint8Array) ||
    input.byteLength === 0 ||
    input.byteLength > STATIC_PDF_LIMITS.bytes
  ) {
    rejectStaticPdf("input byte budget exceeded");
  }
  // Buffer.slice() can alias its input. The constructor creates a private copy
  // before parsing, so a caller cannot mutate it during the asynchronous hash.
  const bytes = new Uint8Array(input);
  const summary = inspectStaticPdf(bytes);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const receipt = staticPdfReceiptSchema.parse({
    profile: STATIC_PDF_PROFILE,
    mime: "application/pdf",
    bytes: bytes.length,
    sha256,
    summary,
  });
  return { bytes, receipt };
}
