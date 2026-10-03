/**
 * Spec 015 T042 — two-step publish confirm tokens (pure, unit-tested).
 *
 * A token binds (product_id, readiness fingerprint, expiry) under an HMAC
 * keyed by the server-side service key (never leaves the server, never
 * appears in the token). At confirm time the caller re-runs readiness and
 * the token is valid only when the fresh fingerprint matches — so a product
 * edited between preview and confirm cannot be published on a stale preview.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const PUBLISH_CONFIRM_TTL_MS = 15 * 60 * 1000;

function signingKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!key) throw new Error("publish confirm unavailable: service key not configured");
  return key;
}

/** Stable fingerprint of the publish-relevant state the preview showed. */
export function fingerprintPublishState(input: unknown): string {
  return createHash("sha256").update(JSON.stringify(input) ?? "null").digest("hex");
}

export function issuePublishConfirmToken(args: {
  productId: string;
  fingerprint: string;
  nowMs?: number;
}): string {
  const exp = (args.nowMs ?? Date.now()) + PUBLISH_CONFIRM_TTL_MS;
  const body = `${args.productId}.${args.fingerprint}.${exp}`;
  const sig = createHmac("sha256", signingKey()).update(body).digest("hex");
  return `${body}.${sig}`;
}

export function verifyPublishConfirmToken(args: {
  token: string;
  productId: string;
  fingerprint: string;
  nowMs?: number;
}): { ok: true } | { ok: false; code: string } {
  const parts = args.token.split(".");
  if (parts.length !== 4) return { ok: false, code: "confirm_token_invalid" };
  const [productId, fingerprint, expRaw, sig] = parts;
  if (productId !== args.productId) return { ok: false, code: "confirm_token_invalid" };
  if (fingerprint !== args.fingerprint) return { ok: false, code: "confirm_token_stale" };
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= (args.nowMs ?? Date.now())) {
    return { ok: false, code: "confirm_token_expired" };
  }
  const expected = createHmac("sha256", signingKey())
    .update(`${productId}.${fingerprint}.${expRaw}`)
    .digest("hex");
  try {
    if (!timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) {
      return { ok: false, code: "confirm_token_invalid" };
    }
  } catch {
    return { ok: false, code: "confirm_token_invalid" };
  }
  return { ok: true };
}
