/**
 * Runtime + compile-time registry of known analytics events.
 *
 * - Runtime: `validateEvent(name, props)` lists missing required keys so the
 *   DEV `console.warn` in `track()` catches typos / shape drift.
 * - Compile-time: `EventProps` maps each event name to its prop shape so the
 *   typed overload of `track()` rejects unknown names and missing/extra props
 *   at the call site.
 *
 * To register a new event: add it to BOTH `EventProps` (types) and
 * `ANALYTICS_EVENTS` (runtime required keys).
 */

// ── Compile-time prop shapes ─────────────────────────────────────────────
type Tier = "free" | "plus" | "pro" | "elite" | string;

export interface EventProps {
  page_view: { path: string; referrer?: string | null; title?: string | null };
  upgrade_banner_impression: { source: string; current_tier: Tier };
  upgrade_banner_click: {
    source: string;
    current_tier: Tier;
    target_tier: Tier;
  };
  club_limit_upsell_impression: { current_tier: Tier; limit: number };
  club_limit_upsell_click: { current_tier: Tier; target_tier: Tier };
  mvp_empty_cta_click: Record<string, never>;
  chat_unread_help_open: { session_id: string };
  chat_unread_help_close: { session_id: string };
  prayer_location_saved: { source: "initial" | "change" | string };
  prayer_location_cleared: Record<string, never>;
  notification_open: {
    source: "push" | "inapp";
    type: string | null;
    has_url: boolean;
  };
  requests_deeplink_open: { source: "notification" | "chats" | string };
  payment_thread_unread_cleared: {
    session_id: string;
    participant_id: string;
    count: number;
    via: "focus" | "click" | "reopen";
  };
  payment_reply_retry: {
    session_id: string;
    participant_id: string;
    attempt: number;
  };
  prayer_context_load: {
    session_id: string;
    outcome: "success" | "empty" | "error";
    reason: string | null;
    render_latency_ms?: number;
  };
  prayer_context_retry: { session_id: string; attempt: number };
  nearest_mosque_load: {
    session_id: string;
    outcome: "hit" | "miss" | "error";
    distance_m?: number | null; // D8-F1: no longer emitted (practice signal)
    overpass_latency_ms?: number | null;
    cache_source?: "memory" | "db" | "overpass" | null;
    render_latency_ms?: number;
  };
  nearest_mosque_retry: { session_id: string; attempt: number };
  session_validated_first_time: {
    session_id: string;
    user_id: string;
    validated_attendance_count?: number;
  };
}

export type KnownEventName = keyof EventProps;

// ── Runtime required-key map (kept in sync with EventProps) ──────────────
export type EventSchema = { required: readonly string[] };

export const ANALYTICS_EVENTS = {
  page_view: { required: ["path"] },
  upgrade_banner_impression: { required: ["source", "current_tier"] },
  upgrade_banner_click: { required: ["source", "current_tier", "target_tier"] },
  club_limit_upsell_impression: { required: ["current_tier", "limit"] },
  club_limit_upsell_click: { required: ["current_tier", "target_tier"] },
  mvp_empty_cta_click: { required: [] },
  chat_unread_help_open: { required: ["session_id"] },
  chat_unread_help_close: { required: ["session_id"] },
  prayer_location_saved: { required: ["source"] },
  prayer_location_cleared: { required: [] },
  notification_open: { required: ["source", "type", "has_url"] },
  requests_deeplink_open: { required: ["source"] },
  payment_thread_unread_cleared: {
    required: ["session_id", "participant_id", "count", "via"],
  },
  payment_reply_retry: {
    required: ["session_id", "participant_id", "attempt"],
  },
  prayer_context_load: { required: ["session_id", "outcome"] },
  prayer_context_retry: { required: ["session_id", "attempt"] },
  nearest_mosque_load: { required: ["session_id", "outcome"] },
  nearest_mosque_retry: { required: ["session_id", "attempt"] },
  session_validated_first_time: { required: ["session_id", "user_id"] },
} as const satisfies Record<KnownEventName, EventSchema>;

export function validateEvent(name: string, props: Record<string, unknown> | undefined): string[] {
  const schema = (ANALYTICS_EVENTS as Record<string, EventSchema | undefined>)[name];
  if (!schema) return [];
  return schema.required.filter(
    (k) => props == null || props[k] === undefined || props[k] === null,
  );
}
