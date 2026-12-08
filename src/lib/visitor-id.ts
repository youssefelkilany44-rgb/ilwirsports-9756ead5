/**
 * Anonymous first-party visitor id (ilwir.visitor.id), stable across tabs and
 * sessions so analytics funnels can be attributed per visitor. Random UUID,
 * no PII, never sent to ad platforms except as Meta/TikTok external_id
 * (SHA-256 hashed server-side). Not set in worship contexts.
 */
import { isWorshipContext } from "@/lib/worship-privacy";

const KEY = "ilwir.visitor.id";
let cached: string | null = null;

export function getVisitorId(): string | null {
  if (typeof window === "undefined") return null;
  if (isWorshipContext(window.location.pathname)) return null;
  if (cached) return cached;
  try {
    let v = localStorage.getItem(KEY);
    if (!v) {
      v = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(KEY, v);
    }
    cached = v;
    return v;
  } catch {
    cached = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return cached;
  }
}
