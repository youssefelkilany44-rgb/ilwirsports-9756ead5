/**
 * One place that decides whether a timezone string is a real IANA zone the
 * runtime can format with.
 *
 * Upstream providers (Open-Meteo, AlAdhan) usually return a valid IANA name,
 * but a missing or bogus value must never be silently treated as UTC: that
 * turns a prayer or forecast time into a different instant without telling
 * anyone. Callers either fall back to a verified zone or fail closed.
 */
export function isValidIanaTimezone(tz: string | null | undefined): tz is string {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}
