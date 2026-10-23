// T180 (Phase C move): server-only hashing for guest reviews. `node:crypto` must never be
// reachable from client code, and session-reviews.functions.ts is imported by routes.
import { createHash } from "node:crypto";

/** SHA-256 hex of the normalized guest email. The plain-text email never reaches the DB. */
export function hashGuestEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex");
}

/** SHA-256 hex of the caller IP, for rate limiting without storing the IP. */
export function hashIp(rawIp: string): string {
  return createHash("sha256").update(rawIp.trim(), "utf8").digest("hex");
}
