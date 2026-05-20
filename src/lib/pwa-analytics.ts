/**
 * PWA install analytics — canonical event schema.
 *
 * All events are logged to `pwa_install_events` with shape:
 *   { event: PwaEvent, platform, browser, user_id, created_at }
 *
 * Funnel order:
 *   PROMPT_SHOWN  → INSTALL_STARTED → INSTALL_COMPLETED
 *                 ↘ DISMISSED       (or MAYBE_LATER / NEVER)
 *                 ↘ UNSUPPORTED     (mobile browser but not eligible)
 */

export const PWA_EVENTS = {
  PROMPT_SHOWN: "shown",
  INSTALL_STARTED: "install_started",
  INSTALL_COMPLETED: "installed",
  ACCEPTED: "accepted",
  DISMISSED: "dismissed",
  MAYBE_LATER: "maybe_later",
  NEVER: "never",
  UNSUPPORTED_SHOWN: "unsupported_shown",
} as const;

export type PwaEvent = (typeof PWA_EVENTS)[keyof typeof PWA_EVENTS];

export const FUNNEL_STEPS: { key: PwaEvent; label: string }[] = [
  { key: PWA_EVENTS.PROMPT_SHOWN, label: "Prompt shown" },
  { key: PWA_EVENTS.INSTALL_STARTED, label: "Install started" },
  { key: PWA_EVENTS.INSTALL_COMPLETED, label: "Install completed" },
  { key: PWA_EVENTS.DISMISSED, label: "Dismissed" },
];

export function computeFunnel(events: { event: string }[]) {
  const counts: Record<string, number> = {};
  for (const e of events) counts[e.event] = (counts[e.event] ?? 0) + 1;
  const shown = counts[PWA_EVENTS.PROMPT_SHOWN] ?? 0;
  const started = counts[PWA_EVENTS.INSTALL_STARTED] ?? 0;
  const completed = counts[PWA_EVENTS.INSTALL_COMPLETED] ?? 0;
  const dismissed =
    (counts[PWA_EVENTS.DISMISSED] ?? 0) +
    (counts[PWA_EVENTS.MAYBE_LATER] ?? 0) +
    (counts[PWA_EVENTS.NEVER] ?? 0);
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
  return {
    counts,
    steps: [
      { key: "shown", label: "Prompt shown", value: shown, rate: 100 },
      {
        key: "started",
        label: "Install started",
        value: started,
        rate: pct(started, shown),
      },
      {
        key: "completed",
        label: "Install completed",
        value: completed,
        rate: pct(completed, shown),
      },
      {
        key: "dismissed",
        label: "Dismissed",
        value: dismissed,
        rate: pct(dismissed, shown),
      },
    ],
  };
}
