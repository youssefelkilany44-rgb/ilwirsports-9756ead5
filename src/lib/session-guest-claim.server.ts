// RV4 — server-only hashing for the guest review claim. `node:crypto` must never be reachable from
// client code, and session-guest-claim.functions.ts is imported by the review routes.
import { createHash } from "node:crypto";

/**
 * SHA-256 hex of a claim token.
 *
 * The token is generated in the browser that posts the review and kept in sessionStorage. Only this
 * hash is stored with the review, so the review id alone is never a credential: an attacker who
 * guesses a review id still cannot claim it without the browser's token.
 */
export function hashClaimToken(token: string): string {
  return createHash("sha256").update(token.trim(), "utf8").digest("hex");
}
