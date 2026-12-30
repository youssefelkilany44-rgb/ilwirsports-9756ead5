/**
 * Anonymous first-party visitor id (ilwir.visitor.id), stable across tabs and
 * sessions so analytics funnels can be attributed per visitor. Random UUID,
 * no PII, never sent to ad platforms except as Meta/TikTok external_id
 * (SHA-256 hashed server-side). Not set in worship contexts.
 */
import { isWorshipContext } from "@/lib/worship-privacy";

const KEY = "ilwir.visitor.id";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cached: string | null = null;

/**
 * RFC 4122 v4 UUID. crypto.randomUUID needs a secure context and is missing
 * on some mobile browsers; crypto.getRandomValues covers those, and the last
 * fallback still returns a UUID shape because analytics_events.visitor_id is
 * a Postgres uuid column (a timestamp string is rejected with 400).
 */
export function newUuid(): string {
  try {
    if (typeof crypto !== "undefined") {
      if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
      if (typeof crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      }
    }
  } catch {
    // fall through to Math.random
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function getVisitorId(): string | null {
  if (typeof window === "undefined") return null;
  if (isWorshipContext(window.location.pathname)) return null;
  if (cached) return cached;
  try {
    let v = localStorage.getItem(KEY);
    if (!isValidUuid(v)) {
      // Legacy timestamp ids stored before UUID-only ids are rejected by the
      // uuid visitor_id column, so replace them with a real UUID.
      v = newUuid();
      localStorage.setItem(KEY, v);
    }
    cached = v;
    return v;
  } catch {
    cached = newUuid();
    return cached;
  }
}
