/**
 * Current consecutive-day streak ending "today" (or yesterday, if today has not
 * qualified yet). Pure and timezone-anchored by the caller: `todayKey` is the
 * local calendar date (YYYY-MM-DD) in the app's canonical zone, and `qualifies`
 * decides whether a given date key counts.
 *
 * The walk is UTC-deterministic (T00:00:00Z + 24h steps), so it does not depend
 * on the server's timezone — the anchor comes entirely from `todayKey`. This is
 * what lets the Deen prayer day flip at Kuala Lumpur midnight instead of at the
 * server's (UTC) midnight, which is ~8am local.
 */
export function currentDayStreak(
  todayKey: string,
  qualifies: (dateKey: string) => boolean,
): number {
  const key = (d: Date) => d.toISOString().slice(0, 10);
  let cur = new Date(`${todayKey}T00:00:00Z`);
  if (Number.isNaN(cur.getTime())) return 0;
  // If today hasn't qualified yet, a run ending yesterday still counts.
  if (!qualifies(key(cur))) cur = new Date(cur.getTime() - 86_400_000);
  let streak = 0;
  while (qualifies(key(cur))) {
    streak += 1;
    cur = new Date(cur.getTime() - 86_400_000);
  }
  return streak;
}
