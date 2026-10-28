/**
 * 026 T035 — the guided walks, surfaced where a new player actually looks.
 *
 * The guides already existed in `walkthrough-guides.ts` but nothing on the home
 * Ask surface pointed at them. Three is deliberate: the empty state sits above
 * the composer on a 375 px screen, and a fourth card pushes the input out of
 * view. Each card links to its own destination, so the player lands on the real
 * page rather than a simulated tour.
 */
import { getGuide, type Guide, type WalkthroughId } from "@/lib/ask-ilwir/walkthrough-guides";
import type { Locale } from "@/lib/i18n";

/** The three that answer "I just opened the app, now what?". */
export const HOME_GUIDE_IDS: readonly WalkthroughId[] = [
  "join_session",
  "check_in_qr",
  "create_session",
];

/** Resolve the home guides for a locale; unknown ids are dropped, never faked. */
export function homeGuides(locale: Locale): Guide[] {
  const guides: Guide[] = [];
  for (const id of HOME_GUIDE_IDS) {
    const guide = getGuide(id, locale);
    if (guide) guides.push(guide);
  }
  return guides;
}
