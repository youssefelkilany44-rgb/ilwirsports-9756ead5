/**
 * Marketing email consent, one-click unsubscribe and marketing mail headers.
 *
 * Kept deliberately separate from the transactional dispatcher
 * (`send.server.ts`). Nothing in this file is imported by transactional code,
 * and transactional mail never carries marketing headers.
 *
 * - Consent is opt-in and defaults OFF: no row, or opted_in=false, means the
 *   user is excluded from every marketing audience.
 * - Unsubscribe tokens are HMAC-SHA256 signed with the existing server secret
 *   env name `SIGNED_ACTION_SECRET` (fail closed when unset or shorter than 32
 *   chars). The token is domain-separated with the `mu1` prefix and its own
 *   payload shape, so a session one-tap token (`sa1`) can never be replayed
 *   here and a marketing token can never be replayed as a session action.
 * - Pure functions take the secret and clock as arguments so they are testable
 *   without the environment. Only the route reads env.
 */

export const MARKETING_TOKEN_PREFIX = "mu1";
export const MARKETING_TOKEN_TTL_SECONDS = 180 * 24 * 3600;
export const MARKETING_HEADER_UNSUBSCRIBE = "List-Unsubscribe";
export const MARKETING_HEADER_UNSUBSCRIBE_POST = "List-Unsubscribe-Post";
export const MARKETING_UNSUBSCRIBE_POST_VALUE = "List-Unsubscribe=One-Click";
export const MARKETING_UNSUBSCRIBE_PATH = "/api/public/marketing-unsubscribe";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_SECRET_LENGTH = 32;

export interface MarketingConsentRow {
  user_id: string;
  opted_in: boolean;
  opted_in_at: string | null;
  unsubscribed_at: string | null;
}

/** Consent is granted only by an explicit opted_in=true row that has not been withdrawn. */
export function isMarketingOptedIn(row: MarketingConsentRow | null | undefined): boolean {
  return !!row && row.opted_in === true && row.unsubscribed_at == null;
}

/**
 * Campaign audience projection. Input order is kept, duplicates removed,
 * and anyone without a live opt-in is dropped (default OFF).
 */
export function selectMarketingAudience(
  userIds: readonly string[],
  consents: ReadonlyMap<string, MarketingConsentRow>,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of userIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (isMarketingOptedIn(consents.get(id))) out.push(id);
  }
  return out;
}

/** Pure withdrawal: consent off, timestamped. Opt-in history is preserved. */
export function applyUnsubscribe(
  row: MarketingConsentRow | null | undefined,
  nowIso: string,
): MarketingConsentRow {
  return {
    user_id: row?.user_id ?? "",
    opted_in: false,
    opted_in_at: row?.opted_in_at ?? null,
    unsubscribed_at: nowIso,
  };
}

function b64urlEncodeString(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecodeBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function usableSecret(secret: string | null | undefined): string | null {
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function sign(signingInput: string, secret: string): Promise<Uint8Array> {
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(signingInput),
  );
  return new Uint8Array(sig);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Mint an unsubscribe token for one user. Throws when the secret is unusable. */
export async function signUnsubscribeToken(args: {
  userId: string;
  secret: string | null | undefined;
  nowMs: number;
  ttlSeconds?: number;
}): Promise<string> {
  const secret = usableSecret(args.secret);
  if (!secret) throw new Error("marketing unsubscribe secret not configured");
  if (!UUID_RE.test(args.userId)) throw new Error("invalid user id");
  const ttl = Math.max(
    300,
    Math.min(
      MARKETING_TOKEN_TTL_SECONDS,
      Math.round(args.ttlSeconds ?? MARKETING_TOKEN_TTL_SECONDS),
    ),
  );
  const exp = Math.floor(args.nowMs / 1000) + ttl;
  const payloadB64 = b64urlEncodeString(JSON.stringify({ v: 1, sub: args.userId, exp }));
  const signingInput = `${MARKETING_TOKEN_PREFIX}.${payloadB64}`;
  const sig = b64urlEncodeBytes(await sign(signingInput, secret));
  return `${signingInput}.${sig}`;
}

export type VerifyUnsubscribeResult =
  { ok: true; userId: string } | { ok: false; error: "CONFIG" | "INVALID" | "EXPIRED" };

/** Verify signature first (constant time), then payload shape, then expiry. */
export async function verifyUnsubscribeToken(args: {
  token: string | null | undefined;
  secret: string | null | undefined;
  nowMs: number;
}): Promise<VerifyUnsubscribeResult> {
  const secret = usableSecret(args.secret);
  if (!secret) return { ok: false, error: "CONFIG" };
  if (typeof args.token !== "string" || args.token.length === 0 || args.token.length > 1024) {
    return { ok: false, error: "INVALID" };
  }
  const parts = args.token.split(".");
  if (parts.length !== 3 || parts[0] !== MARKETING_TOKEN_PREFIX)
    return { ok: false, error: "INVALID" };
  const [prefix, payloadB64, sigB64] = parts;

  const presented = b64urlDecodeBytes(sigB64);
  if (!presented || presented.length === 0) return { ok: false, error: "INVALID" };
  const expected = await sign(`${prefix}.${payloadB64}`, secret);
  if (!constantTimeEqual(presented, expected)) return { ok: false, error: "INVALID" };

  const payloadBytes = b64urlDecodeBytes(payloadB64);
  if (!payloadBytes) return { ok: false, error: "INVALID" };
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, error: "INVALID" };
  }
  const p = payload as { v?: unknown; sub?: unknown; exp?: unknown };
  if (p.v !== 1 || typeof p.sub !== "string" || !UUID_RE.test(p.sub) || typeof p.exp !== "number") {
    return { ok: false, error: "INVALID" };
  }
  if (Math.floor(args.nowMs / 1000) >= p.exp) return { ok: false, error: "EXPIRED" };
  return { ok: true, userId: p.sub };
}

export function unsubscribeUrlFor(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${MARKETING_UNSUBSCRIBE_PATH}?t=${encodeURIComponent(token)}`;
}

/** Headers every marketing mail must carry (RFC 2369 + RFC 8058 one-click). */
export function marketingMailHeaders(unsubscribeUrl: string): Record<string, string> {
  if (!/^https:\/\//.test(unsubscribeUrl)) throw new Error("unsubscribe URL must be https");
  return {
    [MARKETING_HEADER_UNSUBSCRIBE]: `<${unsubscribeUrl}>`,
    [MARKETING_HEADER_UNSUBSCRIBE_POST]: MARKETING_UNSUBSCRIBE_POST_VALUE,
  };
}

export interface ConsentStore {
  /** Writes consent off for the user. Resolves true when the row was written. */
  unsubscribe(userId: string, nowIso: string): Promise<boolean>;
}

export const UNSUBSCRIBE_OK_BODY = "You are unsubscribed from ILWIR SPORTS marketing emails.";
const INVALID_BODY = "This unsubscribe link is invalid or has expired.";
const UNAVAILABLE_BODY = "Unsubscribe is temporarily unavailable. Please try again later.";

/**
 * Shared handler for GET (link click) and POST (RFC 8058 one-click).
 * Idempotent: unsubscribing twice is fine. Never echoes the token or any PII.
 */
export async function handleMarketingUnsubscribe(args: {
  token: string | null | undefined;
  secret: string | null | undefined;
  nowMs: number;
  store: ConsentStore;
}): Promise<{ status: number; body: string }> {
  const verified = await verifyUnsubscribeToken({
    token: args.token,
    secret: args.secret,
    nowMs: args.nowMs,
  });
  if (!verified.ok) {
    if (verified.error === "CONFIG") return { status: 503, body: UNAVAILABLE_BODY };
    return { status: 400, body: INVALID_BODY };
  }
  try {
    const ok = await args.store.unsubscribe(verified.userId, new Date(args.nowMs).toISOString());
    return ok
      ? { status: 200, body: UNSUBSCRIBE_OK_BODY }
      : { status: 503, body: UNAVAILABLE_BODY };
  } catch {
    return { status: 503, body: UNAVAILABLE_BODY };
  }
}

/** The only write path for a caller's own marketing consent (see the 023 migration). */
export const SET_MARKETING_CONSENT_RPC = "set_my_marketing_email_consent";

/** What the settings switch may show: a boolean only, never timestamps or user ids. */
export function marketingConsentView(row: MarketingConsentRow | null | undefined): { opted_in: boolean } {
  return { opted_in: isMarketingOptedIn(row) };
}
