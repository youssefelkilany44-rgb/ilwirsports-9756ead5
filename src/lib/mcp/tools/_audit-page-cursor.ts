/**
 * A timestamp-only cursor silently skips rows when many audit events share
 * created_at. Stable newest-first pagination uses (created_at, id) jointly.
 *
 * Opaque v1 cursor is a presentation token, NOT an authorization credential.
 * Caller role, actor scope and product filters are always re-applied per page.
 */
export type AuditPageCursor = { at: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{12,256}$/;
// Preserve PostgreSQL's full microsecond precision. Date.toISOString()
// truncates .123456Z to .123Z and would omit audit rows at page boundaries.
// Strict RFC3339 grammar also prevents PostgREST OR-filter injection.
export const PG_TIMESTAMP =
  /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
export function validTimestamp(value: string): boolean {
  if (!PG_TIMESTAMP.test(value) || !Number.isFinite(Date.parse(value))) return false;
  // Date.parse normalizes some invalid dates (e.g. February 30);
  // reject them without changing microseconds or the original timezone.
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDays = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && day <= maxDays[month];
}

export function encodeAuditPageCursor(row: { created_at: string; id: string }): string {
  if (!UUID.test(row.id)) throw new Error("Invalid audit row identity");
  if (!validTimestamp(row.created_at)) throw new Error("Invalid audit timestamp");
  const at = row.created_at; // exact database precision (up to 6 fractional digits)
  return Buffer.from(JSON.stringify({ v: 1, at, id: row.id.toLowerCase() }), "utf8").toString(
    "base64url",
  );
}

export function decodeAuditPageCursor(value: string): AuditPageCursor | null {
  if (!TOKEN.test(value)) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value || bytes.length > 192) return null;
    const obj: unknown = JSON.parse(bytes.toString("utf8"));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const row = obj as Record<string, unknown>;
    if (
      row.v !== 1 ||
      typeof row.at !== "string" ||
      typeof row.id !== "string" ||
      !UUID.test(row.id)
    )
      return null;
    if (!validTimestamp(row.at)) return null;
    const at = row.at; // Never normalize away PostgreSQL microseconds or timezone.
    return { at, id: row.id.toLowerCase() };
  } catch {
    return null;
  }
}

/** PostgREST OR filter for descending created_at, descending UUID id. */
export function auditPageFilter(cursor: AuditPageCursor): string {
  return `created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`;
}
