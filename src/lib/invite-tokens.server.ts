/**
 * Server-only HMAC signing + hashing for premium invite tokens.
 *
 * Secrets live in the `app_secrets` table (single source of truth, no
 * env juggling). Two short-lived in-memory caches keep both the secret
 * and the latest verification math fast under load.
 */
import { createHash, createHmac } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const SECRET_KEY = "invite_hmac_secret";

let cachedSecret: { value: string; fetchedAt: number } | null = null;
const SECRET_TTL_MS = 5 * 60 * 1000;

async function getInviteSecret(): Promise<string> {
  if (cachedSecret && Date.now() - cachedSecret.fetchedAt < SECRET_TTL_MS) {
    return cachedSecret.value;
  }
  const { data, error } = await supabaseAdmin
    .from("app_secrets")
    .select("value")
    .eq("key", SECRET_KEY)
    .maybeSingle();
  if (error || !data?.value) {
    throw new Error("Invite signing secret not configured");
  }
  cachedSecret = { value: data.value, fetchedAt: Date.now() };
  return data.value;
}

/**
 * Deterministic SHA-256 hash of a code. Only the hash is persisted, so a
 * database leak never reveals usable invite tokens.
 */
export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code.toUpperCase()).digest("hex");
}

/**
 * Compute the 6-char base32 signature for a given code. Signature binds
 * the code to the server's secret so tampered codes are rejected before
 * a DB roundtrip.
 */
export async function signInviteCode(code: string): Promise<string> {
  const secret = await getInviteSecret();
  const mac = createHmac("sha256", secret).update(code.toUpperCase()).digest();
  return toBase32(mac).slice(0, 6);
}

/** Constant-time signature verification. */
export async function verifyInviteSignature(
  code: string,
  signature: string,
): Promise<boolean> {
  const expected = await signInviteCode(code);
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= expected.charCodeAt(i) ^ signature.toUpperCase().charCodeAt(i);
  }
  return mismatch === 0;
}

// RFC4648 base32 (no padding)
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function toBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
