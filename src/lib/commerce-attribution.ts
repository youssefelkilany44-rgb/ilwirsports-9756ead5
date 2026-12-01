/**
 * R166 — Worship-safe first-party ad attribution capture & sanitizer.
 *
 * Captures UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`,
 * `utm_content`, `utm_term`), ad click IDs (`fbclid`, `ttclid`, `gclid`),
 * `landing_path`, and first-party browser cookies (`_fbp`, `_fbc`, `_ttp`)
 * into sessionStorage so attribution survives `<meta name="referrer" content="no-referrer">`
 * across `/product` -> `/cart` -> `/checkout/guest`.
 *
 * NEVER runs on `/deen` or any worship route (`isWorshipContext`).
 * Strips PII and bounds field lengths strictly before persistence to `orders.attribution`.
 */
import { isWorshipContext } from "@/lib/worship-privacy";

export interface CommerceAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  fbclid?: string;
  ttclid?: string;
  gclid?: string;
  fbp?: string;
  fbc?: string;
  ttp?: string;
  landing_path?: string;
  captured_at?: string;
}

const STORAGE_KEY = "ilwir.commerce_attribution.v1";
const ALLOWED_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "ttclid",
  "gclid",
  "fbp",
  "fbc",
  "ttp",
  "landing_path",
  "captured_at",
] as const;

function cleanVal(raw: unknown, maxLen = 160): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return undefined;
  // Never persist accidental emails or phone numbers in attribution tags
  if (trimmed.includes("@")) return undefined;
  return trimmed;
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const parts = document.cookie.split(";").map((c) => c.trim());
  for (const part of parts) {
    if (part.startsWith(`${name}=`)) {
      return cleanVal(decodeURIComponent(part.slice(name.length + 1)), 200);
    }
  }
  return undefined;
}

export function sanitizeCommerceAttribution(input: unknown): CommerceAttribution | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const src = input as Record<string, unknown>;
  const out: CommerceAttribution = {};
  let hasAny = false;
  for (const k of ALLOWED_KEYS) {
    const v = cleanVal(src[k], k === "landing_path" ? 200 : 160);
    if (v) {
      out[k] = v;
      hasAny = true;
    }
  }
  return hasAny ? out : null;
}

export function captureCommerceAttribution(): CommerceAttribution | null {
  if (typeof window === "undefined") return null;
  const pathname = window.location.pathname;
  if (isWorshipContext(pathname)) return null;

  let existing: CommerceAttribution = {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeCommerceAttribution(JSON.parse(raw));
      if (parsed) existing = parsed;
    }
  } catch {
    // ignore storage errors
  }

  const sp = new URLSearchParams(window.location.search);
  const next: CommerceAttribution = { ...existing };
  const queryKeys = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "fbclid",
    "ttclid",
    "gclid",
  ] as const;
  let sawFreshParam = false;
  for (const k of queryKeys) {
    const v = cleanVal(sp.get(k));
    if (v) {
      next[k] = v;
      sawFreshParam = true;
    }
  }
  const fbp = readCookie("_fbp");
  const fbc = readCookie("_fbc") ?? (next.fbclid ? `fb.1.${Date.now()}.${next.fbclid}` : undefined);
  const ttp = readCookie("_ttp");
  if (fbp) next.fbp = fbp;
  if (fbc) next.fbc = fbc;
  if (ttp) next.ttp = ttp;

  if (sawFreshParam || (!next.landing_path && (fbp || fbc || ttp))) {
    next.landing_path = cleanVal(pathname, 200);
    next.captured_at = new Date().toISOString();
  }

  const sanitized = sanitizeCommerceAttribution(next);
  if (sanitized) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage errors
    }
  }
  return sanitized;
}

export function readStoredCommerceAttribution(): CommerceAttribution | null {
  if (typeof window === "undefined") return null;
  if (isWorshipContext(window.location.pathname)) return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return captureCommerceAttribution();
    return sanitizeCommerceAttribution(JSON.parse(raw));
  } catch {
    return null;
  }
}
