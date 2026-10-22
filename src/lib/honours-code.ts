/**
 * ILWIR Honours — Code of Conduct acceptance.
 *
 * A player agrees once, before their first competitive result is filed. The
 * acceptance is stored device-locally with the same localStorage pattern the
 * shipped TournamentOnboardingSheet uses, so this needs no migration and no
 * server round-trip on the submit path. It is therefore a per-device record, not
 * a legal audit trail — when a server-side ledger is wanted, this module is the
 * single place that changes.
 *
 * Every accessor fails OPEN on storage errors (private mode, disabled storage):
 * a player must never be locked out of reporting a real match because the
 * browser refused to persist a preference.
 */

export const HONOURS_CODE_VERSION = "v1";
export const HONOURS_CODE_LS_KEY = `ilwir:honours-code:${HONOURS_CODE_VERSION}`;

/** One pillar of the code. The `title`/`body` here are the English source of
 *  record; the translated copy lives in the i18n dictionary and is reached
 *  through `@/lib/honours-pillars` (022 / LG / T032). */
export type HonoursPillar = {
  key: string;
  title: string;
  body: string;
};

/** The five pillars, in the order they are shown. Exported so tests and any
 *  future surface (settings, league registration) stay in lockstep. */
export const HONOURS_PILLARS: readonly HonoursPillar[] = [
  {
    key: "punctuality",
    title: "Show up, on time",
    body: "Confirm only what you can honour. Late or no-show without notice costs your reliability score.",
  },
  {
    key: "sportsmanship",
    title: "Play it clean",
    body: "No ball abuse, no racquet abuse, no calling lines in your own favour. Report the true score.",
  },
  {
    key: "respect",
    title: "Respect every player",
    body: "Every background, every level, every language. Trash talk that targets a person is not banter.",
  },
  {
    key: "minors",
    title: "Protect the young",
    body: "Players under 18 play with a parent or guardian monitoring. Adults never arrange private contact.",
  },
  {
    key: "harassment",
    title: "Zero tolerance",
    body: "Harassment of any kind ends a season. Report it in-app — it is reviewed, not ignored.",
  },
];

/** True when this device has already recorded acceptance of the current code. */
export function hasAcceptedHonoursCode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(HONOURS_CODE_LS_KEY) != null;
  } catch {
    // Storage unavailable — treat as accepted so the gate can never trap a player.
    return true;
  }
}

/** Record acceptance. Returns the ISO timestamp written (or null if it could not persist). */
export function acceptHonoursCode(now: Date = new Date()): string | null {
  if (typeof window === "undefined") return null;
  const stamp = now.toISOString();
  try {
    localStorage.setItem(HONOURS_CODE_LS_KEY, stamp);
    return stamp;
  } catch {
    return null;
  }
}
