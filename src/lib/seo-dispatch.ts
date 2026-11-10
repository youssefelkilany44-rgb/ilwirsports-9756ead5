/**
 * Pure helpers shared by the `/api/public/seo-dispatch` server route, the
 * `scripts/dispatch-seo-workflow.mjs` CLI, the admin diagnostics page, and
 * the Vitest suite. Keeping them isolated lets the test runner import them
 * without booting the TanStack server runtime.
 */

/** Current verified source repository. Never silently dispatch to the stale Lovable remix. */
export const SEO_CANONICAL_REPOSITORY = "youssefelkilany44-rgb/ilwirsports-9756ead5";

export function isCurrentSeoRepository(repo: string | null): boolean {
  return repo === SEO_CANONICAL_REPOSITORY;
}

/** Resolve the GitHub repo from either `GITHUB_REPOSITORY` or `GITHUB_REPO`. */
export function resolveRepo(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.GITHUB_REPOSITORY || env.GITHUB_REPO || "";
  return /^[^/\s]+\/[^/\s]+$/.test(raw) ? raw : null;
}

/** Reject empty or too-short shared dispatch keys. */
export function validateDispatchKey(key: string | undefined | null): {
  ok: boolean;
  reason?: string;
} {
  if (!key) return { ok: false, reason: "SEO_DISPATCH_KEY is not configured" };
  if (key.length < 16)
    return { ok: false, reason: "SEO_DISPATCH_KEY must be at least 16 characters" };
  return { ok: true };
}

/** Status codes that warrant a retry under exponential backoff. */
export function isTransient(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** 500ms → 1s → 2s → 4s schedule used for GitHub API retries. */
export function backoffMs(attempt: number, baseMs = 500): number {
  return baseMs * 2 ** (attempt - 1);
}

/** Retry an HTTP-returning function on transient failures. */
export async function withRetry<T extends { res: Response }>(
  fn: () => Promise<T>,
  {
    attempts = 4,
    baseMs = 500,
    sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  } = {},
): Promise<T & { attempt: number }> {
  let last!: T;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    last = await fn();
    if (!isTransient(last.res.status)) return { ...last, attempt };
    if (attempt < attempts) await sleep(backoffMs(attempt, baseMs));
  }
  return { ...last, attempt: attempts };
}

// ---------------------------------------------------------------------------
// CSRF + rate-limit primitives (Phase-5 dispatch hardening)
// ---------------------------------------------------------------------------

/** Timing-safe string compare to avoid leaking the dispatch key via timing. */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Read a cookie value from a Cookie header. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

/** 32-byte URL-safe token from the platform RNG (Web Crypto, available in Workers). */
export function newCsrfToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Build the cookie string for the CSRF token. Strict SameSite blocks
 *  cross-site form-POSTs; HttpOnly is intentionally NOT set so the admin UI
 *  can read it and echo via `x-csrf-token`. */
export function csrfCookie(token: string, maxAgeSec = 3600): string {
  return `seo_csrf=${token}; Path=/; Max-Age=${maxAgeSec}; SameSite=Strict; Secure`;
}

/** Verify that the request carries a matching CSRF cookie + header pair. */
export function verifyCsrf(request: Request): { ok: true } | { ok: false; reason: string } {
  const cookie = readCookie(request.headers.get("cookie"), "seo_csrf");
  const header = request.headers.get("x-csrf-token");
  if (!cookie)
    return { ok: false, reason: "missing seo_csrf cookie — GET /api/public/seo-dispatch first" };
  if (!header) return { ok: false, reason: "missing x-csrf-token header" };
  if (!timingSafeEqualStr(cookie, header)) return { ok: false, reason: "csrf token mismatch" };
  return { ok: true };
}

/** Per-process sliding-window limiter, keyed by ip+session.
 *  Cloudflare Workers reuse isolates for short periods, so this throttles
 *  bursts effectively without needing external state. Legit single-tester
 *  flows (≤ DISPATCH_LIMIT calls per window) are unaffected. */
const dispatchHits = new Map<string, number[]>();
export const DISPATCH_LIMIT = 5;
export const DISPATCH_WINDOW_MS = 60_000;

export function rateLimit(
  key: string,
  { limit = DISPATCH_LIMIT, windowMs = DISPATCH_WINDOW_MS, now = Date.now() } = {},
): { ok: boolean; remaining: number; retryAfterMs: number } {
  const hits = (dispatchHits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    const retryAfterMs = windowMs - (now - hits[0]);
    dispatchHits.set(key, hits);
    return { ok: false, remaining: 0, retryAfterMs };
  }
  hits.push(now);
  dispatchHits.set(key, hits);
  return { ok: true, remaining: limit - hits.length, retryAfterMs: 0 };
}

/** Best-effort caller identity for the limiter. */
export function callerKey(request: Request): string {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const session = readCookie(request.headers.get("cookie"), "seo_csrf") ?? "anon";
  return `${ip}|${session.slice(0, 16)}`;
}

/** Test-only: reset the in-memory hit map. */
export function __resetRateLimit() {
  dispatchHits.clear();
}
