function pad(n: number) {
  return n.toString().padStart(2, "0");
}
function fmt(d: Date) {
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z"
  );
}

export function buildIcs(args: {
  uid: string;
  title: string;
  description?: string | null;
  location?: string | null;
  start: Date;
  end?: Date | null;
  url?: string;
  /** IANA timezone (e.g. "Asia/Kuala_Lumpur"). When provided, DTSTART/DTEND
   *  are emitted in local wall-clock form with TZID — calendar clients then
   *  show the event in that zone regardless of the viewer's local time. */
  tzid?: string | null;
}) {
  const start = args.start;
  const end = args.end ?? new Date(args.start.getTime() + 90 * 60 * 1000);
  const dt = (d: Date) =>
    args.tzid ? `;TZID=${args.tzid}:${fmtLocal(d, args.tzid)}` : `:${fmt(d)}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ILWIR Sports//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${args.uid}@ilwir`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART${dt(start)}`,
    `DTEND${dt(end)}`,
    `SUMMARY:${escapeIcs(args.title)}`,
    args.description ? `DESCRIPTION:${escapeIcs(args.description)}` : "",
    args.location ? `LOCATION:${escapeIcs(args.location)}` : "",
    args.url ? `URL:${args.url}` : "",
    "BEGIN:VALARM",
    "TRIGGER:-PT60M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(args.title)} starts in 1 hour`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

function fmtLocal(d: Date, tzid: string) {
  // Render the date in the target IANA zone as YYYYMMDDTHHMMSS (no Z).
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tzid,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}${get("month")}${get("day")}T${get("hour") === "24" ? "00" : get("hour")}${get("minute")}${get("second")}`;
}

export function downloadIcs(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeIcs(v: string) {
  return v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
