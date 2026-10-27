/**
 * RV4 — the guest review claim token, held by the browser that posted the review.
 *
 * The review id alone must not be a credential: anyone who can read a review id (a shared link, a
 * screenshot, a guess) would otherwise be able to ask for a sign-in link on it. The browser generates
 * this token when it posts the review, the server stores only its SHA-256 hash, and the claim needs
 * the token back. sessionStorage is the right lifetime: it survives the email round-trip in the same
 * tab and dies with it.
 *
 * Client-safe on purpose: no `node:crypto`, no server import. `globalThis.crypto` is available in every
 * browser this app supports and in the Node the tests run on.
 */

const TOKEN_BYTES = 32;

export function createReviewClaimToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  const webCrypto = globalThis.crypto;
  if (!webCrypto?.getRandomValues) throw new Error("secure_random_unavailable");
  webCrypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function reviewClaimStorageKey(reviewId: string): string {
  return `ilwir:review-claim:${reviewId}`;
}

export function saveReviewClaimToken(reviewId: string, token: string): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(reviewClaimStorageKey(reviewId), token);
  } catch {
    // Storage quota or private mode: the claim simply will not be offered on return.
  }
}

export function loadReviewClaimToken(reviewId: string): string | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    return window.sessionStorage.getItem(reviewClaimStorageKey(reviewId));
  } catch {
    return null;
  }
}

export function clearReviewClaimToken(reviewId: string): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.removeItem(reviewClaimStorageKey(reviewId));
  } catch {
    // Nothing to do: the token is a convenience, not a credential on its own.
  }
}

/**
 * The review id carried back by the one-tap link (`?claim_review=<id>`).
 * Read from the URL rather than the route's search schema, so the route tree is untouched.
 */
export function readClaimReviewIdFromLocation(search?: string | null): string | null {
  const raw = search ?? (typeof window === "undefined" ? "" : window.location.search);
  if (!raw) return null;
  const value = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw).get("claim_review");
  if (!value) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}
