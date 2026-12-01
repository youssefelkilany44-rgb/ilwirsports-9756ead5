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
  // Anchor in UTC (Z form) — universally honored by Google/Apple/Outlook,
  // each viewer sees it in their own local zone. We additionally publish the
  // author's IANA zone via X-WR-TIMEZONE so calendars that respect it (Google,
  // Apple) label the event with the original zone.
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ILWIR Sports//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    args.tzid ? `X-WR-TIMEZONE:${args.tzid}` : "",
    "BEGIN:VEVENT",
    `UID:${args.uid}@ilwir`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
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
  // RFC 5545 line folding: any line >75 octets must be folded with CRLF + space.
  return lines.map(foldIcsLine).join("\r\n");
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const chunk = i === 0 ? line.slice(0, 75) : line.slice(i, i + 74);
    out.push(i === 0 ? chunk : " " + chunk);
    i += i === 0 ? 75 : 74;
  }
  return out.join("\r\n");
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

/**
 * R164: Direct Google Calendar template URL — opens Google Calendar app cleanly
 * on Android & iOS without raw .ics download friction.
 */
export function buildGoogleCalendarUrl(args: {
  title: string;
  description?: string | null;
  location?: string | null;
  start: Date;
  end?: Date | null;
  url?: string;
  tzid?: string | null;
}): string {
  const start = args.start;
  const end = args.end ?? new Date(args.start.getTime() + 90 * 60 * 1000);
  const detailsParts = [args.description?.trim(), args.url ? `Session link: ${args.url}` : null].filter(Boolean);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: args.title,
    dates: `${fmt(start)}/${fmt(end)}`,
  });
  if (detailsParts.length > 0) params.set("details", detailsParts.join("\n\n"));
  if (args.location?.trim()) params.set("location", args.location.trim());
  if (args.tzid?.trim()) params.set("ctz", args.tzid.trim());
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcs(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // R164: Delay revocation so async iOS Safari / Android Chrome downloads finish cleanly.
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* noop */
    }
  }, 10_000);
}

function escapeIcs(v: string) {
  return v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
