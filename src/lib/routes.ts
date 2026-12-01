/**
 * ILWIR SPORTS — premium URL & link architecture.
 *
 * Centralized constants + builders so the app NEVER ships:
 *   - UUIDs in shareable URLs
 *   - query-string IDs
 *   - cheap "?id=" referral links
 *   - inconsistent domains
 *
 * The canonical domain is https://ilwirsports.app. All share / OG / deep
 * link surfaces must build their URLs through these helpers, so a future
 * domain change is a one-line edit here.
 *
 * Internal navigation (TanStack `<Link to="...">`) still uses route paths
 * — these builders return absolute URLs for sharing, OG, deferred deep
 * links, and analytics attribution.
 */

/**
 * Premium top-level URL namespace. These short, human-readable prefixes
 * map onto the existing canonical app routes via alias redirects.
 */
export const PREMIUM_PATHS = {
  user: "/u",
  session: "/session",
  club: "/club",
  clubLegacy: "/clubs",
  join: "/join",
  invite: "/invite",
  ref: "/ref",
  deen: "/deen",
  store: "/store",
  host: "/host",
  verify: "/verify",
  elite: "/elite",
  discover: "/discover",
  saved: "/saved",
  privacy: "/privacy",
  terms: "/terms",
  guidelines: "/guidelines",
  shippingReturns: "/shipping-returns",
} as const;

/**
 * Hard-coded fallback so a misconfigured / empty origin (e.g. tree-shake
 * bug, accidental empty-string override) still produces a branded URL
 * pointing at the canonical domain instead of `https:///...`.
 */
export const BRANDED_FALLBACK_ORIGIN = "https://ilwirsports.app";

const RAW_APP_ORIGIN = "https://ilwirsports.app";

function normalizeOrigin(origin: string | undefined | null): string {
  const trimmed = (origin ?? "").trim().replace(/\/+$/, "");
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return BRANDED_FALLBACK_ORIGIN;
  return trimmed;
}

export const APP_ORIGIN = normalizeOrigin(RAW_APP_ORIGIN);
export const APP_BRAND = "ILWIR SPORTS";

/**
 * THE single canonical helper for building any branded / shareable URL.
 * Every QR code, share sheet, OG tag, copy-link button, and admin invite
 * MUST go through this — never template `${APP_ORIGIN}/...` inline.
 */
export function brandedUrl(path: string = "/"): string {
  const origin = normalizeOrigin(APP_ORIGIN);
  if (!path) return origin;
  if (/^https?:\/\//i.test(path)) {
    // Already absolute — rewrite origin to canonical brand if it differs.
    try {
      const u = new URL(path);
      return `${origin}${u.pathname}${u.search}${u.hash}`;
    } catch {
      return origin;
    }
  }
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Client-side reachability probe for a generated branded URL. Resolves
 * to `{ ok, status }` — `ok:false` when the URL is unreachable, returns
 * a 4xx/5xx, or times out. Uses HEAD with same-origin credentials and
 * a 4s timeout. NO analytics, NO logging — purely UI feedback for the
 * "Validate links" action before presenting a QR to users.
 */
export type ValidateFailureKind =
  | "timeout"
  | "cors_blocked"
  | "unreachable"
  | "http_error"
  | "fetch_unavailable";

export interface ValidateResult {
  ok: boolean;
  status: number | null;
  /** Machine-readable failure / soft-warning category for UI messaging. */
  kind?: ValidateFailureKind;
  /** Human-readable explanation safe to render in UI. */
  reason?: string;
}

export async function validateBrandedUrl(url: string, timeoutMs = 4000): Promise<ValidateResult> {
  if (typeof fetch === "undefined") {
    return {
      ok: false,
      status: null,
      kind: "fetch_unavailable",
      reason: "This browser can't run the reachability check.",
    };
  }
  const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = ac
    ? setTimeout(() => {
        timedOut = true;
        ac.abort();
      }, timeoutMs)
    : null;
  const timeoutResult = (): ValidateResult => ({
    ok: false,
    status: null,
    kind: "timeout",
    reason: `Validation timed out after ${Math.round(timeoutMs / 1000)}s. The link may be slow or offline — try again.`,
  });
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ac?.signal,
      mode: "cors",
    });
    if (res.ok) return { ok: true, status: res.status };
    return {
      ok: false,
      status: res.status,
      kind: "http_error",
      reason: `Server returned HTTP ${res.status}. The link resolves but the page is broken or missing.`,
    };
  } catch {
    if (timedOut) return timeoutResult();
    // HEAD failed (often CORS) — fall back to no-cors GET to confirm reachability.
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: ac?.signal,
        mode: "no-cors",
      });
      return {
        ok: true,
        status: res.status || 0,
        kind: "cors_blocked",
        reason:
          "Server blocked the HEAD probe (CORS), but the link is reachable. The QR will still work for users.",
      };
    } catch (e2) {
      if (timedOut) return timeoutResult();
      return {
        ok: false,
        status: null,
        kind: "unreachable",
        reason:
          e2 instanceof Error && e2.message
            ? `Link can't be reached (${e2.message}). Check your connection or the domain.`
            : "Link can't be reached. Check your connection or the domain.",
      };
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function abs(path: string): string {
  return brandedUrl(path);
}

/**
 * Absolute share URLs. Use these for `og:url`, native share sheets,
 * WhatsApp / Telegram / iMessage links, QR codes, and email CTAs.
 */
export const shareUrl = {
  user: (handle: string) => abs(`${PREMIUM_PATHS.user}/${handle}`),
  session: (slug: string) => abs(`${PREMIUM_PATHS.session}/${slug}`),
  club: (slug: string) => abs(`${PREMIUM_PATHS.club}/${slug}`),
  join: (slug: string) => abs(`${PREMIUM_PATHS.join}/${slug}`),
  invite: (code: string) => abs(`${PREMIUM_PATHS.invite}/${code.toUpperCase()}`),
  ref: (handle: string) => abs(`${PREMIUM_PATHS.ref}/${handle}`),
  deen: (slug: string) => abs(`${PREMIUM_PATHS.deen}/${slug}`),
  store: (slug: string) => abs(`${PREMIUM_PATHS.store}/${slug}`),
  elite: () => abs(PREMIUM_PATHS.elite),
  host: () => abs(PREMIUM_PATHS.host),
  verify: (tier: string) => abs(`${PREMIUM_PATHS.verify}/${tier}`),
  discover: () => abs(PREMIUM_PATHS.discover),
  privacy: () => abs(PREMIUM_PATHS.privacy),
  terms: () => abs(PREMIUM_PATHS.terms),
  guidelines: () => abs(PREMIUM_PATHS.guidelines),
  shippingReturns: () => abs(PREMIUM_PATHS.shippingReturns),
  root: () => APP_ORIGIN,
  /**
   * Canonical session URL by raw id. Used ONLY as a fallback when no
   * slug has been claimed yet. Always returns the production origin so
   * we never leak sandbox / preview hosts (lovableproject.com etc.).
   */
  sessionById: (id: string) => abs(`/sessions/${id}`),
};

/**
 * Visibility, not access, drives the canonical share URL shape.
 *
 *   PUBLIC                    → `/join/<slug>`   — frictionless, social, viral
 *   PRIVATE / CLUB / UNLISTED → `/invite/<CODE>` — exclusive, curated, VIP
 *
 * The session's `access` selector (open / request-approval / private)
 * ONLY controls RSVP gating and the approval queue — it MUST NOT change
 * which URL we ship to users.
 */
export type SessionVisibility = "public" | "private" | "club" | "unlisted";

/** `/join/<slug>` — the canonical PUBLIC share URL. */
export function buildJoinUrl(slug: string): string {
  return abs(`${PREMIUM_PATHS.join}/${slug.trim()}`);
}

/** `/invite/<CODE>` — preserves exact token case so mixed-case DB tokens never 404. */
export function buildInviteUrl(code: string): string {
  return abs(`${PREMIUM_PATHS.invite}/${code.trim()}`);
}

/** R164: Clean short invite URL `/invite/<slug>/<shortCode>` with Community Builder attribution. */
export function buildShortInviteUrl(slug: string, code: string): string {
  const cleanSlug = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const cleanCode = code.trim();
  if (!cleanSlug) return buildInviteUrl(cleanCode);
  return abs(`${PREMIUM_PATHS.invite}/${cleanSlug}/${cleanCode}`);
}

/**
 * Premium, shareable URL for a session, chosen by VISIBILITY.
 *
 * - `public`                    → `/join/<slug>` when a slug exists.
 * - `private` / `club` / `unlisted` → `/invite/<CODE>` when an invite
 *   code is supplied.
 *
 * Fallbacks (slug missing for public, invite code missing for the
 * gated tiers) degrade to `/sessions/<id>` so the URL is still
 * canonical-origin and shareable, never `window.location.origin` and
 * never a `?invite=` query token. Callers should fetch / mint an
 * invite for non-public sessions whenever possible.
 */
export function buildSessionShareUrl(input: {
  id: string;
  slug?: string | null;
  /** Session visibility — drives URL shape. Defaults to `public`. */
  visibility?: SessionVisibility | null;
  /** Short signed invite code (e.g. `A7K9QX-V8M3K2`) or long token. */
  inviteCode?: string | null;
}): string {
  const slug = (input.slug ?? "").trim();
  const code = (input.inviteCode ?? "").trim();
  const visibility = (input.visibility ?? "public") as SessionVisibility;

  if (visibility === "public") {
    if (slug) return buildJoinUrl(slug);
    return shareUrl.sessionById(input.id);
  }

  // private / club / unlisted — invite URL is canonical
  if (code) return buildInviteUrl(code);
  return shareUrl.sessionById(input.id);
}

/**
 * Premium, shareable URL for a session invite TOKEN. Routes through
 * `/invite/<TOKEN>` so the token lives in the path — never as a
 * `?invite=` query string. The token may be either:
 *   - a signed short code (`CODE-SIG`, see `invite-tokens.ts`), or
 *   - a long base64url `session_invites.token`.
 * Both are accepted by the `/invite/$code` route reader.
 */
export function buildSessionInviteShareUrl(token: string): string {
  return buildInviteUrl(token);
}

/**
 * Internal path builders for `<Link to>` etc. Identical to shareUrl but
 * relative — keeps app navigation domain-agnostic (works on preview,
 * staging, custom domains) while OG tags always use APP_ORIGIN.
 */
export const path = {
  user: (handle: string) => `${PREMIUM_PATHS.user}/${handle}`,
  session: (slug: string) => `${PREMIUM_PATHS.session}/${slug}`,
  club: (slug: string) => `${PREMIUM_PATHS.club}/${slug}`,
  join: (slug: string) => `${PREMIUM_PATHS.join}/${slug}`,
  invite: (code: string) => `${PREMIUM_PATHS.invite}/${code.toUpperCase()}`,
  ref: (handle: string) => `${PREMIUM_PATHS.ref}/${handle}`,
  deen: (slug: string) => `${PREMIUM_PATHS.deen}/${slug}`,
  store: (slug: string) => `${PREMIUM_PATHS.store}/${slug}`,
};

/** UUID v4 sniff — used to detect & rewrite legacy `/sessions/<uuid>` links. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function looksLikeUuid(v: string): boolean {
  return UUID_RE.test(v);
}
/** Shared UUID guard — use before dispatching any PostgREST request keyed by an id. */
export const isUUID = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/**
 * Generate a short signed-looking invite code (6 chars, alphanumeric).
 * Excludes confusing characters (0/O, 1/I/L). Pair with a signed token in
 * the next slice if cryptographic verification is required.
 */
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateInviteCode(len = 6): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
  }
  return out;
}
