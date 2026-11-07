/** Session wizard time fields are local wall-clock strings, not UTC instants.
 * Only accept a future start and a strictly later end before advancing.
 * Conversion to UTC happens once at submission in sessions.new.tsx.
 */
export function isValidSessionWindow(
  startLocal: string,
  endLocal: string,
  nowMs: number,
): boolean {
  if (!startLocal || !endLocal) return false;
  const start = new Date(startLocal).getTime();
  const end = new Date(endLocal).getTime();
  return Number.isFinite(start) && Number.isFinite(end) && start > nowMs && end > start;
}
