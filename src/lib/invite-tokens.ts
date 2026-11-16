/**
 * ILWIR signed-invite token helpers (client-safe).
 *
 * URL shape: `/invite/<CODE>-<SIG>`
 *   - CODE: 6-char alphabet [A-HJ-NP-Z2-9] (no confusing chars)
 *   - SIG:  6-char base32 truncated HMAC-SHA256 (server-side, see
 *     `invite-tokens.server.ts`)
 *
 * Both halves travel in the path, so the link itself is the credential.
 * Verification is two-layer:
 *   1. signature check (rejects tampered codes without a DB roundtrip)
 *   2. database lookup of the code hash + expiry + max-uses
 *
 * Pure-client utilities only — no node:crypto. Server-side signing &
 * verification live in `invite-tokens.server.ts`.
 */

export const INVITE_CODE_LEN = 16;
export const INVITE_SIG_LEN = 6;

const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
// Code alphabet excludes confusing chars 0, O, 1, I, L.
// Legacy 6-char codes stay valid; new codes are 16 chars (~79 bits).
const INVITE_CODE_RE = /^(?:[A-HJKMNP-Z2-9]{6}|[A-HJKMNP-Z2-9]{16})$/;
// Signature alphabet is the union of RFC4648 base32 (server signing output:
// `[A-Z2-7]`) and the code alphabet's digits (`8`,`9`). Excludes `0`/`1` for
// safety; tolerates legacy fixtures that use 8/9 in the sig half.
const INVITE_SIG_RE = /^[A-Z2-9]{6}$/;
const INVITE_TOKEN_RE = /^([A-HJKMNP-Z2-9]{6}|[A-HJKMNP-Z2-9]{16})-([A-Z2-9]{6})$/;

export interface ParsedInvite {
  code: string;
  signature: string;
}

/** Parse `/invite/<code>-<sig>`. Returns null when malformed. */
export function parseInviteToken(raw: string): ParsedInvite | null {
  if (!raw) return null;
  const m = raw.toUpperCase().match(INVITE_TOKEN_RE);
  if (!m) return null;
  return { code: m[1], signature: m[2] };
}

/** Validate a bare 6-char code (without signature). */
export function isInviteCode(v: string): boolean {
  return INVITE_CODE_RE.test(v);
}

/** Validate the signature portion. */
export function isInviteSignature(v: string): boolean {
  return INVITE_SIG_RE.test(v);
}

/**
 * Generate a fresh random 6-char code. NOT signed — the server adds the
 * HMAC signature before persisting and returning the full token.
 */
export function generateRawInviteCode(len = INVITE_CODE_LEN): string {
  const bytes = new Uint8Array(len);
  let out = "";
  // Rejection sampling with a CSPRNG: no modulo bias, no Math.random fallback.
  const limit = 256 - (256 % INVITE_ALPHABET.length);
  while (out.length < len) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < len && out.length < len; i++) {
      if (bytes[i] < limit) out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
    }
  }
  return out;
}

/** Stitch a code + signature into the canonical token used in URLs. */
export function formatInviteToken(code: string, signature: string): string {
  return `${code.toUpperCase()}-${signature.toUpperCase()}`;
}
