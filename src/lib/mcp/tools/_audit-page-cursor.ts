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

export function encodeAuditPageCursor(row: { created_at: string; id: string }): string {
  if (!UUID.test(row.id)) throw new Error("Invalid audit row identity");
  const at = new Date(row.created_at).toISOString();
  return Buffer.from(JSON.stringify({ v: 1, at, id: row.id.toLowerCase() }), "utf8").toString("base64url");
}

export function decodeAuditPageCursor(value: string): AuditPageCursor | null {
  if (!TOKEN.test(value)) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value || bytes.length > 192) return null;
    const obj: unknown = JSON.parse(bytes.toString("utf8"));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const row = obj as Record<string, unknown>;
    if (row.v !== 1 || typeof row.at !== "string" || typeof row.id !== "string" || !UUID.test(row.id)) return null;
    const at = new Date(row.at).toISOString();
    if (at !== row.at) return null;
    return { at, id: row.id.toLowerCase() };
  } catch {
    return null;
  }
}

/** PostgREST OR filter for descending created_at, descending UUID id. */
export function auditPageFilter(cursor: AuditPageCursor): string {
  return `created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`;
}
