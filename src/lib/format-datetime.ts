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

export const DEFAULT_APP_TIMEZONE = "Asia/Kuala_Lumpur";

export const userTimeZone: string =
  (typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().timeZone) || DEFAULT_APP_TIMEZONE;

const dateFmt = new Intl.DateTimeFormat("en-MY", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: DEFAULT_APP_TIMEZONE,
});

const dateLongFmt = new Intl.DateTimeFormat("en-MY", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: DEFAULT_APP_TIMEZONE,
});

const timeFmt = new Intl.DateTimeFormat("en-MY", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: DEFAULT_APP_TIMEZONE,
});

const tzShortFmt = new Intl.DateTimeFormat("en-MY", {
  timeZoneName: "short",
  timeZone: DEFAULT_APP_TIMEZONE,
});

function toDate(iso: string | number | Date | null | undefined): Date | null {
  if (iso == null || iso === "") return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sameLocalDay(a: Date, b: Date, timeZone: string = DEFAULT_APP_TIMEZONE): boolean {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  });
  return fmt.format(a) === fmt.format(b);
}

/** Short weekday + day + month, e.g. "Mon, 12 May". */
export function formatDate(
  iso: string | Date | null | undefined,
  timeZone: string = DEFAULT_APP_TIMEZONE,
): string {
  const d = toDate(iso);
  if (!d) return "";
  if (timeZone === DEFAULT_APP_TIMEZONE) return dateFmt.format(d);
  return new Intl.DateTimeFormat("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(d);
}

/** Local time, e.g. "6:00 PM" or "18:00" depending on locale. */
export function formatTime(
  iso: string | Date | null | undefined,
  timeZone: string = DEFAULT_APP_TIMEZONE,
): string {
  const d = toDate(iso);
  if (!d) return "";
  if (timeZone === DEFAULT_APP_TIMEZONE) return timeFmt.format(d);
  return new Intl.DateTimeFormat("en-MY", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(d);
}

/**
 * Map an app locale to an Intl locale tag. Latin digits are forced for
 * Arabic and Urdu so dates/times match the prices and counts elsewhere in
 * the UI. Unknown or "en" falls back to the historical "en-MY" output.
 */
export function intlLocaleFor(locale?: string | null): string {
  switch (locale) {
    case "ms": return "ms-MY";
    case "ar": return "ar-u-nu-latn";
    case "id": return "id-ID";
    case "tr": return "tr-TR";
    case "ur": return "ur-PK-u-nu-latn";
    case "fr": return "fr-FR";
    case "zh": return "zh-CN";
    default: return "en-MY";
  }
}

/** Locale-aware short weekday + day + month. `locale` is an app locale code. */
export function formatDateLocalized(
  iso: string | Date | null | undefined,
  locale?: string | null,
  timeZone: string = DEFAULT_APP_TIMEZONE,
): string {
  const d = toDate(iso);
  if (!d) return "";
  if (!locale || locale === "en") return formatDate(iso, timeZone);
  return new Intl.DateTimeFormat(intlLocaleFor(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(d);
}

/** Locale-aware 12-hour time. `locale` is an app locale code. */
export function formatTimeLocalized(
  iso: string | Date | null | undefined,
  locale?: string | null,
  timeZone: string = DEFAULT_APP_TIMEZONE,
): string {
  const d = toDate(iso);
  if (!d) return "";
  if (!locale || locale === "en") return formatTime(iso, timeZone);
  return new Intl.DateTimeFormat(intlLocaleFor(locale), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(d);
}

/** Local timezone short name, e.g. "GMT+8", "MYT", "PDT". */
export function formatTimeZone(
  iso?: string | Date | null,
  timeZone: string = DEFAULT_APP_TIMEZONE,
): string {
  const d = toDate(iso) ?? new Date();
  const fmt =
    timeZone === DEFAULT_APP_TIMEZONE
      ? tzShortFmt
      : new Intl.DateTimeFormat("en-MY", { timeZoneName: "short", timeZone });
  const parts = fmt.formatToParts(d);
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
  opts: { withTimeZone?: boolean; timeZone?: string } = {},
): string {
  const start = toDate(startIso);
  if (!start) return "";
  const end = toDate(endIso);
  const tzStr = opts.timeZone ?? DEFAULT_APP_TIMEZONE;
  const tz = opts.withTimeZone === false ? "" : ` ${formatTimeZone(start, tzStr)}`;

  if (end && sameLocalDay(start, end, tzStr)) {
    return `${formatDate(start, tzStr)} · ${formatTime(start, tzStr)} – ${formatTime(end, tzStr)}${tz}`;
  }
  if (end) {
    return `${formatDate(start, tzStr)} ${formatTime(start, tzStr)} → ${formatDate(end, tzStr)} ${formatTime(end, tzStr)}${tz}`;
  }
  return `${formatDate(start, tzStr)} · ${formatTime(start, tzStr)}${tz}`;
}

/**
 * Long form for detail pages: "Monday, May 12 · 6:00 PM – 7:30 PM GMT+8".
 */
export function formatSessionRangeLong(
  startIso: string | Date | null | undefined,
  endIso?: string | Date | null,
  opts: { timeZone?: string; locale?: string | null } = {},
): string {
  const start = toDate(startIso);
  if (!start) return "";
  const end = toDate(endIso);
  const tzStr = opts.timeZone ?? DEFAULT_APP_TIMEZONE;
  const tz = ` ${formatTimeZone(start, tzStr)}`;
  if (opts.locale && opts.locale !== "en") {
    const tag = intlLocaleFor(opts.locale);
    const dayFmt = new Intl.DateTimeFormat(tag, { weekday: "long", month: "short", day: "numeric", timeZone: tzStr });
    const clockFmt = new Intl.DateTimeFormat(tag, { hour: "numeric", minute: "2-digit", hour12: true, timeZone: tzStr });
    if (end && sameLocalDay(start, end, tzStr)) {
      return `${dayFmt.format(start)} · ${clockFmt.format(start)} – ${clockFmt.format(end)}${tz}`;
    }
    if (end) {
      return `${dayFmt.format(start)} ${clockFmt.format(start)} → ${dayFmt.format(end)} ${clockFmt.format(end)}${tz}`;
    }
    return `${dayFmt.format(start)} · ${clockFmt.format(start)}${tz}`;
  }
  const dateFmtLong =
    tzStr === DEFAULT_APP_TIMEZONE
      ? dateLongFmt
      : new Intl.DateTimeFormat("en-MY", {
          weekday: "long",
          month: "short",
          day: "numeric",
          timeZone: tzStr,
        });

  if (end && sameLocalDay(start, end, tzStr)) {
    return `${dateFmtLong.format(start)} · ${formatTime(start, tzStr)} – ${formatTime(end, tzStr)}${tz}`;
  }
  if (end) {
    return `${dateFmtLong.format(start)} ${formatTime(start, tzStr)} → ${dateFmtLong.format(end)} ${formatTime(end, tzStr)}${tz}`;
  }
  return `${dateFmtLong.format(start)} · ${formatTime(start, tzStr)}${tz}`;
}

/** Relative countdown, used for live/upcoming pills. */
export function formatRelativeStart(
  iso: string | Date | null | undefined,
  t?: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const d = toDate(iso);
  if (!d) return "";
  const diffMin = Math.round((d.getTime() - Date.now()) / 60000);
  if (diffMin <= 0) return t ? t("sessions.card.live") : "Live";
  if (diffMin < 60) return t ? t("sessions.card.inMin", { n: diffMin }) : `in ${diffMin}m`;
  if (diffMin < 24 * 60) {
    const h = Math.round(diffMin / 60);
    return t ? t("sessions.card.inHour", { n: h }) : `in ${h}h`;
  }
  const days = Math.round(diffMin / (24 * 60));
  return t ? t("sessions.card.inDay", { n: days }) : `in ${days}d`;
}

/** True when the string carries an explicit UTC designator or numeric offset. */
const HAS_OFFSET_RE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

/**
 * Spec 018 FR-018-07 (D-138) — normalise a host-supplied ISO date-time to a
 * UTC instant. Sessions are played in Malaysia, so a bare local time with NO
 * offset (e.g. "2026-10-09T21:30") means 21:30 Asia/Kuala_Lumpur (UTC+8, no
 * DST), NOT 21:30 UTC. An explicit offset or trailing Z is respected as-is.
 *
 * The naive `new Date("2026-10-09T21:30")` reads as the server's local zone
 * (UTC in production), which silently shifted MCP-created sessions by +8h.
 */
export function toMalaysiaIso(input: string): string {
  const s = String(input ?? "").trim();
  if (!s) return s;
  if (HAS_OFFSET_RE.test(s)) return new Date(s).toISOString();
  const withTime = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00` : s;
  return new Date(`${withTime}+08:00`).toISOString();
}

