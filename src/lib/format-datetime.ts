/**
 * Centralized timezone-aware formatters for session timestamps.
 *
 * All functions resolve in the viewer's local IANA timezone (via Intl) and
 * cache `DateTimeFormat` instances for performance. Used across Live /
 * Upcoming / History rows and session detail pages so every surface renders
 * the same instant identically.
 *
 * Inputs are ISO 8601 strings (timestamptz from Supabase). Math is done in
 * UTC ms; only presentation is local — see countdown tests for the same
 * invariant.
 */

export const userTimeZone: string =
  (typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().timeZone) ||
  "UTC";

const dateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});

const dateLongFmt = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "short",
  day: "numeric",
});

const timeFmt = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});


const tzShortFmt = new Intl.DateTimeFormat(undefined, {
  timeZoneName: "short",
});

function toDate(iso: string | number | Date | null | undefined): Date | null {
  if (iso == null || iso === "") return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Short weekday + day + month, e.g. "Mon, 12 May". */
export function formatDate(iso: string | Date | null | undefined): string {
  const d = toDate(iso);
  return d ? dateFmt.format(d) : "";
}

/** Local time, e.g. "6:00 PM" or "18:00" depending on locale. */
export function formatTime(iso: string | Date | null | undefined): string {
  const d = toDate(iso);
  return d ? timeFmt.format(d) : "";
}

/** Local timezone short name, e.g. "GMT+8", "PDT". */
export function formatTimeZone(iso?: string | Date | null): string {
  const d = toDate(iso) ?? new Date();
  const parts = tzShortFmt.formatToParts(d);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/**
 * Canonical session range. Used everywhere a session's start/end is shown.
 *
 * Same day:        "Mon, 12 May · 6:00 PM – 7:30 PM GMT+8"
 * Different days:  "Mon, 12 May 6:00 PM → Tue, 13 May 9:00 AM GMT+8"
 * No end:          "Mon, 12 May · 6:00 PM GMT+8"
 *
 * Pass `withTimeZone: false` to omit the timezone suffix in tight UI.
 */
export function formatSessionRange(
  startIso: string | Date | null | undefined,
  endIso?: string | Date | null,
  opts: { withTimeZone?: boolean } = {},
): string {
  const start = toDate(startIso);
  if (!start) return "";
  const end = toDate(endIso);
  const tz = opts.withTimeZone === false ? "" : ` ${formatTimeZone(start)}`;

  if (end && sameLocalDay(start, end)) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)} – ${timeFmt.format(end)}${tz}`;
  }
  if (end) {
    return `${dateFmt.format(start)} ${timeFmt.format(start)} → ${dateFmt.format(end)} ${timeFmt.format(end)}${tz}`;
  }
  return `${dateFmt.format(start)} · ${timeFmt.format(start)}${tz}`;
}

/**
 * Long form for detail pages: "Monday, May 12 · 6:00 PM – 7:30 PM GMT+8".
 */
export function formatSessionRangeLong(
  startIso: string | Date | null | undefined,
  endIso?: string | Date | null,
): string {
  const start = toDate(startIso);
  if (!start) return "";
  const end = toDate(endIso);
  const tz = ` ${formatTimeZone(start)}`;
  if (end && sameLocalDay(start, end)) {
    return `${dateLongFmt.format(start)} · ${timeFmt.format(start)} – ${timeFmt.format(end)}${tz}`;
  }
  if (end) {
    return `${dateLongFmt.format(start)} ${timeFmt.format(start)} → ${dateLongFmt.format(end)} ${timeFmt.format(end)}${tz}`;
  }
  return `${dateLongFmt.format(start)} · ${timeFmt.format(start)}${tz}`;
}

/** Relative countdown, used for live/upcoming pills. */
export function formatRelativeStart(iso: string | Date | null | undefined): string {
  const d = toDate(iso);
  if (!d) return "";
  const diffMin = Math.round((d.getTime() - Date.now()) / 60000);
  if (diffMin <= 0) return "Live";
  if (diffMin < 60) return `in ${diffMin}m`;
  if (diffMin < 24 * 60) return `in ${Math.round(diffMin / 60)}h`;
  return `in ${Math.round(diffMin / (24 * 60))}d`;
}
