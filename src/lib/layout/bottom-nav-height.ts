/**
 * `--bottom-nav-h` must be measured, not guessed.
 *
 * MEASURED ON THE LIVE SITE, 2026-09-06, iPhone-class viewport 375x812:
 *
 *   bottom nav          top 738, height  75px
 *   PDP sticky Buy bar  top 620, height 106px, bottom 726, css bottom 86px
 *   real gap between them .......................... 12px
 *   gap the design system intends (--action-bar-gap)  18px
 *
 * The token declared `calc(68px + env(safe-area-inset-bottom, 0px))`. The nav
 * actually renders 75px before any safe-area inset, because its height is the
 * sum of a border, `py-1.5`, `pb-[calc(env(safe-area-inset-bottom)+0.5rem)]` and the icon+label
 * stack - none of which the hardcoded 68 tracks. So the constant understated
 * the element it describes by 7px.
 *
 * That 7px is not cosmetic here, because EVERY sticky offset in the app derives
 * from this one token: --action-bar-offset, --fab-offset, --composer-offset and
 * --composer-clearance. A single wrong constant moved every floating bar in
 * every route 7px closer to the tab bar than the design system intended, which
 * is exactly the "sticky Buy Now crowds the bottom navigation" report - and why
 * it shows up on more than one screen.
 *
 * Fixing the constant to 75 would only move the guess. The height legitimately
 * varies: safe-area inset on a notched device, the user's OS font scale, a
 * longer localized label wrapping, RTL. So the nav publishes its own measured
 * height and the rest of the app reads it.
 *
 * The CSS declaration stays as the pre-hydration and no-JS fallback, so a
 * server-rendered first paint still clears the tabs.
 */

/** Only rewrite the variable on a real change; sub-pixel churn would thrash layout. */
const MIN_DELTA_PX = 1;

export const BOTTOM_NAV_HEIGHT_VAR = "--bottom-nav-h";

/**
 * Publish `element`'s rendered height as the shared bottom-nav token.
 * Returns the value written, or null when nothing needed to change.
 *
 * `offsetHeight` already includes the safe-area padding the nav applies to
 * itself, so the inset must NOT be added again here - doing so is how the
 * original constant came to be double-counted in the first place.
 */
export function publishBottomNavHeight(
  element: Pick<HTMLElement, "offsetHeight"> | null,
  root: { style: { setProperty(k: string, v: string): void; getPropertyValue(k: string): string } },
): string | null {
  if (!element) return null;
  const measured = Math.round(element.offsetHeight);
  if (!Number.isFinite(measured) || measured <= 0) return null;

  const next = `${measured}px`;
  const current = root.style.getPropertyValue(BOTTOM_NAV_HEIGHT_VAR);
  const currentPx = Number.parseFloat(current);
  if (Number.isFinite(currentPx) && Math.abs(currentPx - measured) < MIN_DELTA_PX) return null;

  root.style.setProperty(BOTTOM_NAV_HEIGHT_VAR, next);
  return next;
}

/**
 * Hand the token back to the stylesheet when the nav unmounts.
 *
 * Without this, a route that hides the tab bar would keep reserving space for a
 * nav that is no longer on screen - the same class of bug in the other
 * direction.
 */
export function releaseBottomNavHeight(root: {
  style: { removeProperty(k: string): void };
}): void {
  root.style.removeProperty(BOTTOM_NAV_HEIGHT_VAR);
}
