/**
 * Runtime registry of known analytics events and their expected prop shapes.
 *
 * Used by `track()` in DEV to surface a console.warn when an event is emitted
 * with the wrong name (typo) or missing required props — so funnel dashboards
 * never silently break. NO test framework dependencies; this is a tiny
 * runtime guard, not a test file.
 *
 * To register a new event, add its name + required prop keys here.
 */

export type EventSchema = {
  /** Required prop keys. Optional props may also be present and aren't checked. */
  required: readonly string[];
};

export const ANALYTICS_EVENTS = {
  // ── Upgrade banner (sessions history truncation) ─────────────────────
  upgrade_banner_impression: { required: ["source", "current_tier"] },
  upgrade_banner_click: { required: ["source", "current_tier", "target_tier"] },

  // ── Clubs.new tier-limit upsell ──────────────────────────────────────
  club_limit_upsell_impression: { required: ["current_tier", "limit"] },
  club_limit_upsell_click: { required: ["current_tier", "target_tier"] },

  // ── MVP empty-state CTA on profile ───────────────────────────────────
  mvp_empty_cta_click: { required: [] },

  // ── Session-chat unread help modal ───────────────────────────────────
  chat_unread_help_open: { required: ["session_id"] },
  chat_unread_help_close: { required: ["session_id"] },

  // ── Prayer location persistence ──────────────────────────────────────
  prayer_location_saved: { required: ["source"] },
  prayer_location_cleared: { required: [] },
} as const satisfies Record<string, EventSchema>;

export type KnownEventName = keyof typeof ANALYTICS_EVENTS;

export function validateEvent(
  name: string,
  props: Record<string, unknown> | undefined,
): string[] {
  const schema = (ANALYTICS_EVENTS as Record<string, EventSchema | undefined>)[name];
  if (!schema) return []; // unknown events are allowed (not all are registered)
  const missing = schema.required.filter(
    (k) => props == null || props[k] === undefined || props[k] === null,
  );
  return missing;
}
