/**
 * A102: server-side attestation of ONE reusable host-uploaded DuitNow QR.
 * Only this user's private-bucket object is downloaded; URL host/path cannot
 * force an arbitrary network fetch or read another owner's QR.
 */
import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyPaymentQrBytes } from "@/lib/payment-qr-verify.server";
import { verifyReusableSplitHalvesQr } from "@/lib/sessions/split-halves-qr";

const PREFIX = "/storage/v1/object/sign/manual-payments/";
const MAX_BYTES = 5 * 1024 * 1024;
const PATH_FILE = /^qr-(?:mcp-)?[0-9]{8,}\.(?:png|jpg|jpeg|webp)$/i;

/** Pure preflight, also used by tests. Never consume the bearer token. */
export function ownedSplitHalvesQrPath(
  signedUrl: string | null | undefined,
  ownerUserId: string,
  supabaseOrigin: string,
): string | null {
  try {
    if (!signedUrl || !/^[a-f0-9-]{36}$/i.test(ownerUserId)) return null;
    const uri = new URL(signedUrl);
    const trusted = new URL(supabaseOrigin);
    if (uri.protocol !== "https:" || uri.origin !== trusted.origin ||
        !uri.pathname.startsWith(PREFIX)) return null;
    const raw = uri.pathname.slice(PREFIX.length);
    const path = decodeURIComponent(raw);
    const parts = path.split("/");
    if (parts.length !== 2 || parts[0] !== ownerUserId || !PATH_FILE.test(parts[1])) {
      return null;
    }
    // Ensure URLs canonicalize identically to the actual private bucket key.
    if (path.includes("%") || path.includes("\\") || uri.username || uri.password) return null;
    return path;
  } catch {
    return null;
  }
}

/**
 * No DB writes. Call before the canonical host-create transaction.
 * A browser-verified flag alone is not proof of a reusable QR.
 */
export async function assertOwnedStaticDuitNowQr(
  signedUrl: string | null | undefined,
  ownerUserId: string,
): Promise<{ sha256: string }> {
  const key = ownedSplitHalvesQrPath(
    signedUrl,
    ownerUserId,
    process.env.SUPABASE_URL ?? "",
  );
  if (!key) {
    throw new Error("SPLIT_HALVES_QR_UNTRUSTED: upload your own static DuitNow QR for this new session.");
  }
  const { data: file, error } = await supabaseAdmin.storage
    .from("manual-payments")
    .download(key);
  if (error || !file) {
    // A private-bucket object retrieval issue is NOT an image-quality issue.
    // Do not tell the host to replace an otherwise valid payment QR.
    throw new Error("SPLIT_HALVES_QR_STORAGE_UNAVAILABLE: the server cannot access this uploaded QR.");
  }
  if (file.size > MAX_BYTES) {
    throw new Error("SPLIT_HALVES_QR_IMAGE_TOO_LARGE: saved QR exceeds the server file limit.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const verified = await verifyPaymentQrBytes(bytes);
  if (!verified.ok) {
    if (verified.code === "image_too_large") {
      throw new Error("SPLIT_HALVES_QR_IMAGE_TOO_LARGE: saved QR exceeds image dimension limits.");
    }
    if (verified.code === "decoder_unavailable") {
      throw new Error("SPLIT_HALVES_QR_SERVER_UNAVAILABLE: the payment image decoder is not available.");
    }
    if (verified.code !== "qr_unreadable" && verified.code !== "qr_not_found") {
      throw new Error("SPLIT_HALVES_QR_NOT_REUSABLE: the decoded QR does not contain an eligible DuitNow payment payload.");
    }
    throw new Error("SPLIT_HALVES_QR_UNREADABLE: the saved image does not contain a decodable QR.");
  }
  const suitable = verifyReusableSplitHalvesQr(verified.raw);
  if (!suitable.ok) {
    throw new Error(`SPLIT_HALVES_QR_NOT_REUSABLE: ${suitable.reason}`);
  }
  return { sha256: createHash("sha256").update(bytes).digest("hex") };
}
