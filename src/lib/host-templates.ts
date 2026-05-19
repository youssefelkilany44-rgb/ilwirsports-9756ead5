/**
 * ILWIR host notification templates.
 *
 * 16 short, voiced pushes a host can fire mid-session to keep the room
 * informed. Variables in `{braces}` are interpolated at send time from
 * `vars` passed to `sendHostTemplate`.
 *
 * Categories help group the picker UI; the `category` field below is for
 * UI grouping only — every template sends through the central
 * `enqueueNotification` with notification-category `host_op`.
 */

export type HostTemplateKey =
  | "kickoff_now"
  | "starting_in_10"
  | "delayed_15"
  | "delayed_30"
  | "court_change"
  | "venue_change"
  | "weather_warning"
  | "weather_resume"
  | "bring_water"
  | "kit_reminder"
  | "carpool_call"
  | "photo_now"
  | "wrap_in_10"
  | "thanks"
  | "mvp_voting_open"
  | "poll_live";

export type HostTemplate = {
  key: HostTemplateKey;
  category: "logistics" | "timing" | "weather" | "engagement" | "wrap";
  emoji: string;
  /** Short label for the picker grid. */
  label: string;
  /** Variables required for interpolation. */
  vars: readonly string[];
  /** Title sent in the notification. Use {sessionTitle} and any vars. */
  title: string;
  /** Body sent in the notification. */
  body: string;
  /** Priority 1–10. Most host ops are 6 (medium). */
  priority: number;
};

export const HOST_TEMPLATES: HostTemplate[] = [
  // Timing
  {
    key: "kickoff_now",
    category: "timing",
    emoji: "🟢",
    label: "Starting now",
    vars: [],
    title: "🟢 We're starting · {sessionTitle}",
    body: "Get to the court. Whistle's about to blow.",
    priority: 8,
  },
  {
    key: "starting_in_10",
    category: "timing",
    emoji: "⏱",
    label: "Starts in 10 min",
    vars: [],
    title: "⏱ 10 minutes · {sessionTitle}",
    body: "Quick warm-up. We start at the dot.",
    priority: 7,
  },
  {
    key: "delayed_15",
    category: "timing",
    emoji: "⏳",
    label: "Delayed 15 min",
    vars: [],
    title: "⏳ Pushed by 15 min · {sessionTitle}",
    body: "Small delay. Take a breath, we're still on.",
    priority: 7,
  },
  {
    key: "delayed_30",
    category: "timing",
    emoji: "⏳",
    label: "Delayed 30 min",
    vars: [],
    title: "⏳ Pushed by 30 min · {sessionTitle}",
    body: "Half-hour delay. We'll start the moment we can.",
    priority: 7,
  },
  // Logistics
  {
    key: "court_change",
    category: "logistics",
    emoji: "📍",
    label: "Court changed",
    vars: ["court"],
    title: "📍 New court · {sessionTitle}",
    body: "We've moved to {court}. Head over now.",
    priority: 8,
  },
  {
    key: "venue_change",
    category: "logistics",
    emoji: "🗺",
    label: "Venue changed",
    vars: ["venue"],
    title: "🗺 New venue · {sessionTitle}",
    body: "Same time, new place: {venue}. Map's in the session.",
    priority: 8,
  },
  {
    key: "bring_water",
    category: "logistics",
    emoji: "💧",
    label: "Bring water",
    vars: [],
    title: "💧 Hydrate · {sessionTitle}",
    body: "Bring a bottle. It's a sweaty one today.",
    priority: 5,
  },
  {
    key: "kit_reminder",
    category: "logistics",
    emoji: "👕",
    label: "Kit reminder",
    vars: ["kit"],
    title: "👕 Kit check · {sessionTitle}",
    body: "Bring {kit}. Don't be the one without.",
    priority: 5,
  },
  {
    key: "carpool_call",
    category: "logistics",
    emoji: "🚗",
    label: "Carpool call",
    vars: [],
    title: "🚗 Carpool · {sessionTitle}",
    body: "Drivers, drop a comment if you can offer a ride.",
    priority: 5,
  },
  // Weather
  {
    key: "weather_warning",
    category: "weather",
    emoji: "🌧",
    label: "Weather warning",
    vars: [],
    title: "🌧 Weather watch · {sessionTitle}",
    body: "Rain's rolling in. Stay alert — we'll call it if needed.",
    priority: 7,
  },
  {
    key: "weather_resume",
    category: "weather",
    emoji: "☀️",
    label: "Clear to resume",
    vars: [],
    title: "☀️ Back on · {sessionTitle}",
    body: "Sky cleared. We're playing.",
    priority: 7,
  },
  // Engagement
  {
    key: "photo_now",
    category: "engagement",
    emoji: "📸",
    label: "Group photo",
    vars: [],
    title: "📸 Photo time · {sessionTitle}",
    body: "Gather centre court. One frame. No ego.",
    priority: 4,
  },
  {
    key: "poll_live",
    category: "engagement",
    emoji: "🗳",
    label: "Poll is live",
    vars: [],
    title: "🗳 Poll open · {sessionTitle}",
    body: "Drop your vote in the session. Takes 5 seconds.",
    priority: 5,
  },
  {
    key: "mvp_voting_open",
    category: "engagement",
    emoji: "🏆",
    label: "MVP vote open",
    vars: [],
    title: "🏆 MVP vote · {sessionTitle}",
    body: "Pick today's standout. Voting closes soon.",
    priority: 6,
  },
  // Wrap
  {
    key: "wrap_in_10",
    category: "wrap",
    emoji: "🔚",
    label: "Wrapping in 10",
    vars: [],
    title: "🔚 10 to go · {sessionTitle}",
    body: "Last block. Leave it all on the court.",
    priority: 5,
  },
  {
    key: "thanks",
    category: "wrap",
    emoji: "🙏",
    label: "Thank you",
    vars: [],
    title: "🙏 Done · {sessionTitle}",
    body: "Thanks for showing up. No ego. Just ILWIR.",
    priority: 4,
  },
];

export const TEMPLATES_BY_KEY: Record<HostTemplateKey, HostTemplate> =
  Object.fromEntries(HOST_TEMPLATES.map((t) => [t.key, t])) as Record<
    HostTemplateKey,
    HostTemplate
  >;

/** Replace {placeholders} with values from `vars` (plus auto-inject sessionTitle). */
export function interpolateTemplate(
  template: HostTemplate,
  sessionTitle: string,
  vars: Record<string, string> = {},
): { title: string; body: string } {
  const merged: Record<string, string> = { ...vars, sessionTitle };
  const replace = (s: string) =>
    s.replace(/\{(\w+)\}/g, (_m, k: string) =>
      merged[k] != null ? merged[k] : `{${k}}`,
    );
  return { title: replace(template.title), body: replace(template.body) };
}
