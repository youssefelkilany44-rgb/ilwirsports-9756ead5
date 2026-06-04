import { track } from "@/lib/analytics";

/**
 * Sampling + rate limiting for venue badge analytics to keep dashboards
 * usable during fast scrolling.
 *
 * - View events: sampled at 25% AND throttled to one event per
 *   (badge × session) per 60s window.
 * - Click events: never sampled (always tracked) but deduped to one per
 *   (badge × session) per 5s window to prevent double-tap noise.
 */
const VIEW_SAMPLE_RATE = 0.25;
const VIEW_WINDOW_MS = 60_000;
const CLICK_WINDOW_MS = 5_000;
const MAX_KEYS = 500;

const viewSeen = new Map<string, number>();
const clickSeen = new Map<string, number>();

function gc(map: Map<string, number>, windowMs: number) {
  if (map.size <= MAX_KEYS) return;
  const cutoff = Date.now() - windowMs;
  for (const [k, t] of map) if (t < cutoff) map.delete(k);
}

function keyOf(badge: string, sessionId?: string, venueId?: string) {
  return `${badge}|${sessionId ?? venueId ?? "_"}`;
}

export function trackVenueBadgeView(payload: {
  badge: string;
  bucket?: string;
  session_id?: string;
  venue_id?: string;
}) {
  const k = keyOf(payload.badge, payload.session_id, payload.venue_id);
  const now = Date.now();
  const last = viewSeen.get(k) ?? 0;
  if (now - last < VIEW_WINDOW_MS) return;
  if (Math.random() > VIEW_SAMPLE_RATE) return;
  viewSeen.set(k, now);
  gc(viewSeen, VIEW_WINDOW_MS);
  track("venue_badge_view", { ...payload, sampled: true, sample_rate: VIEW_SAMPLE_RATE });
}

export function trackVenueBadgeClick(payload: {
  badge: string;
  bucket?: string;
  session_id?: string;
  venue_id?: string;
}) {
  const k = keyOf(payload.badge, payload.session_id, payload.venue_id);
  const now = Date.now();
  const last = clickSeen.get(k) ?? 0;
  if (now - last < CLICK_WINDOW_MS) return;
  clickSeen.set(k, now);
  gc(clickSeen, CLICK_WINDOW_MS);
  track("venue_badge_click", payload);
}

const trustSeen = new Map<string, number>();
export function trackVenueTrustLineClick(payload: {
  surface: "session_detail" | "host_dashboard" | "venue_profile";
  session_id?: string;
  venue_id?: string;
  venue_slug?: string;
  session_count?: number;
}) {
  const k = `${payload.surface}|${payload.venue_id ?? payload.venue_slug ?? payload.session_id ?? "_"}`;
  const now = Date.now();
  const last = trustSeen.get(k) ?? 0;
  if (now - last < CLICK_WINDOW_MS) return;
  trustSeen.set(k, now);
  gc(trustSeen, CLICK_WINDOW_MS);
  track("venue_trust_line_click", payload);
}

/** Test-only: reset internal rate-limit state. */
export function __resetVenueBadgeAnalytics() {
  viewSeen.clear();
  clickSeen.clear();
  trustSeen.clear();
}
