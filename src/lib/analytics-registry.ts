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
}

export type KnownEventName = keyof EventProps;

// ── Runtime required-key map (kept in sync with EventProps) ──────────────
export type EventSchema = { required: readonly string[] };

export const ANALYTICS_EVENTS = {
  upgrade_banner_impression: { required: ["source", "current_tier"] },
  upgrade_banner_click: { required: ["source", "current_tier", "target_tier"] },
  club_limit_upsell_impression: { required: ["current_tier", "limit"] },
  club_limit_upsell_click: { required: ["current_tier", "target_tier"] },
  mvp_empty_cta_click: { required: [] },
  chat_unread_help_open: { required: ["session_id"] },
  chat_unread_help_close: { required: ["session_id"] },
  prayer_location_saved: { required: ["source"] },
  prayer_location_cleared: { required: [] },
} as const satisfies Record<KnownEventName, EventSchema>;

export function validateEvent(
  name: string,
  props: Record<string, unknown> | undefined,
): string[] {
  const schema = (ANALYTICS_EVENTS as Record<string, EventSchema | undefined>)[name];
  if (!schema) return [];
  return schema.required.filter(
    (k) => props == null || props[k] === undefined || props[k] === null,
  );
}
