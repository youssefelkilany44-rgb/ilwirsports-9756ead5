/**
 * Pure venue "peak activity period" + "prayer-friendly" computation.
 *
 * A venue's busiest hour and its prayer-friendliness are LOCAL-time concepts on
 * a Malaysia-first app. `start_at` is a timestamptz; bucketing it with the
 * server's `getHours()` (UTC on the host) shifted every venue's peak by the
 * UTC↔MYT offset (+8h) — an 8 PM MYT session (12:00 UTC) was counted as noon —
 * and made the prayer-friendly heuristic compare density against the WRONG
 * hours entirely, since zuhr/maghrib windows are Malaysian local times.
 *
 * Bucketing by KL-local hour (via hourInTz) fixes both. Kept pure so it can be
 * unit-tested without Supabase.
 */
import { hourInTz } from "@/lib/prayer-reference";

export const VENUE_STATS_TZ = "Asia/Kuala_Lumpur";
const MIN_SESSIONS_FOR_PEAK = 3;

export function labelHour(h: number): string {
  if (h < 6) return "Early mornings";
  if (h < 11) return `Mornings (${h}–${h + 2}am)`;
  if (h < 14) return "Midday";
  if (h < 17) return `Afternoons (${h - 12}–${h - 10}pm)`;
  if (h < 21) return `Evenings (${h - 12}–${h - 10}pm)`;
  return "Late night";
}

export type VenuePeakStats = {
  peakHour: number | null;
  peakHourLabel: string | null;
  prayerFriendly: boolean | null;
};

/**
 * @param startAts ISO timestamps (timestamptz) of this month's sessions at the venue.
 * @param tz IANA zone the venue's local clock runs in (defaults to KL).
 */
export function computeVenuePeakStats(
  startAts: readonly string[],
  tz: string = VENUE_STATS_TZ,
): VenuePeakStats {
  if (startAts.length < MIN_SESSIONS_FOR_PEAK) {
    return { peakHour: null, peakHourLabel: null, prayerFriendly: null };
  }

  const hourly = new Array<number>(24).fill(0);
  for (const iso of startAts) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) continue;
    hourly[hourInTz(d, tz)]++;
  }

  let bestH = -1;
  let bestN = 0;
  for (let h = 0; h < 24; h++) {
    if (hourly[h] > bestN) {
      bestN = hourly[h];
      bestH = h;
    }
  }

  const peakHour = bestH >= 0 ? bestH : null;
  const peakHourLabel = bestH >= 0 ? labelHour(bestH) : null;

  // Prayer-friendly: zero density during KL-local zuhr (13–15) or maghrib
  // (18–20) while the surrounding hours DO see play.
  const around = (a: number, b: number) => hourly.slice(a, b).reduce((s, n) => s + n, 0);
  const respectsZuhr = around(13, 15) === 0 && (around(11, 13) > 0 || around(15, 17) > 0);
  const respectsMaghrib = around(18, 20) === 0 && (around(16, 18) > 0 || around(20, 22) > 0);
  const prayerFriendly = respectsZuhr || respectsMaghrib;

  return { peakHour, peakHourLabel, prayerFriendly };
}
