/** Server-only QR decoding; imported only inside authenticated admin handlers. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type {
  StoreDuitNowQrChecks,
  StoreDuitNowQrPreviewResult,
} from "@/lib/hitpay-settings.types";

const STORE_QR_BUCKET = "manual-payments";
const STORE_QR_PREFIX = "store-duitnow-qr/";
const MAX_QR_IMAGE_BYTES = 5 * 1024 * 1024;

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function decodeAndVerifyStoreDuitNowQr(
  actorId: string,
  filePath: string,
  allowHistoricalMcpPath = false,
): Promise<{
  preview: StoreDuitNowQrPreviewResult;
  rawHash: string;
}> {
  if (
    (!filePath.startsWith(STORE_QR_PREFIX) &&
      !(allowHistoricalMcpPath && filePath.startsWith("store-duitnow/"))) ||
    filePath.includes("..")
  ) {
    throw new Error(
      "[duitnow_qr_invalid] Invalid QR storage path — upload the QR image through the admin QR studio.",
    );
  }

  const { data: blob, error } = await supabaseAdmin.storage
    .from(STORE_QR_BUCKET)
    .download(filePath);
  if (error || !blob) {
    throw new Error(
      "[duitnow_qr_invalid] Uploaded QR file was not found in secure storage — upload the PNG again.",
    );
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_QR_IMAGE_BYTES) {
    throw new Error(
      "[duitnow_qr_invalid] QR image exceeds the 5 MB limit — upload a cropped PNG of the QR.",
    );
  }

  const { isMalaysiaMyrEmvQr, verifyPaymentQrBytes } =
    await import("@/lib/payment-qr-verify.server");
  const verified = await verifyPaymentQrBytes(bytes);
  if (!verified.ok) {
    throw new Error(
      `[duitnow_qr_invalid] ${verified.reason} — upload a clear, uncropped DuitNow QR.`,
    );
  }
  const parsed = verified.parsed;

  if (!isMalaysiaMyrEmvQr(parsed) || !parsed.isDuitNow) {
    throw new Error(
      "[duitnow_qr_invalid] QR must be a Malaysian DuitNow EMVCo QR with country MY and, if present, currency MYR (458).",
    );
  }

  const checks: StoreDuitNowQrChecks = {
    decoded: true,
    emvco: true,
    crc_valid: true,
    country_my: parsed.countryCode === "MY",
    currency_myr: true,
    kind: "duitnow_emvco",
  };

  const rawHash = await sha256Hex(verified.raw);
  const diffHash = await sha256Hex(
    JSON.stringify({ actorId, filePath, merchantName: parsed.merchantName, rawHash }),
  );

  return {
    preview: {
      file_path: filePath,
      merchant_name: parsed.merchantName,
      checks,
      diff_hash: diffHash,
    },
    rawHash,
  };
}
