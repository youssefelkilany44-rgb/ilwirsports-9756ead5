/**
 * Spec 017 FR-017-70 — premium URL suggestion that carries the session time:
 *   "Seri Riana Residence Futsal" 21:00–23:00 MYT → "seri-riana-residence-futsal-9-00pm-to-11-00pm"
 * Time words already in the title are stripped first so they never repeat.
 * Malaysia time (Asia/Kuala_Lumpur), always fits the 48-char slug limit.
 */
import { sessionSlugify, SESSION_SLUG_MAX } from "@/lib/slug";

function klTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);
  const h = parts.find((p) => p.type === "hour")?.value ?? "";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  const ap = (parts.find((p) => p.type === "dayPeriod")?.value ?? "").toLowerCase();
  return `${h}-${m}${ap}`;
}

export function suggestSessionSlug(title: string, startAt: string | null, endAt: string | null): string {
  const base = sessionSlugify(
    String(title ?? "")
      // drop any time ranges already in the title ("9:00pm to 10:00pm", "9pm-10pm")
      .replace(/\b\d{1,2}([:.]\d{2})?\s*(am|pm)?\s*(to|-|–|until)\s*\d{1,2}([:.]\d{2})?\s*(am|pm)\b/gi, " ")
      .replace(/\b\d{1,2}([:.]\d{2})?\s*(am|pm)\b/gi, " "),
  );
  const a = klTime(startAt);
  const b = klTime(endAt);
  const time = a && b ? `${a}-to-${b}` : a ?? "";
  if (!time) return base.slice(0, SESSION_SLUG_MAX).replace(/-+$/, "");
  const room = SESSION_SLUG_MAX - time.length - 1;
  const head = base.slice(0, Math.max(0, room)).replace(/-+$/, "");
  return (head ? `${head}-${time}` : time).replace(/-+/g, "-");
}
