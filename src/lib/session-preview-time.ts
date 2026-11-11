/**
 * Public invite times are rendered during SSR and again during hydration.
 * Never use the server/browser default timezone or locale for visible text:
 * the server is UTC while many athletes are in Malaysia (MYT, UTC+08).
 * Explicitly label the time zone so overseas invitees are not misled.
 */
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

export function formatPublicSessionWhenMYT(input: string | null | undefined): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const timestamp = Date.parse(input);
  if (!Number.isFinite(timestamp)) return null;
  const myt = new Date(timestamp + MYT_OFFSET_MS);
  const hour24 = myt.getUTCHours();
  const hour12 = hour24 % 12 || 12;
  const minute = String(myt.getUTCMinutes()).padStart(2, "0");
  return `${WEEKDAYS[myt.getUTCDay()]}, ${MONTHS[myt.getUTCMonth()]} ${myt.getUTCDate()} · ${hour12}:${minute} ${hour24 < 12 ? "AM" : "PM"} MYT`;
}
