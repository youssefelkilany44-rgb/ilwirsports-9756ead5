/**
 * Escapes one CSV cell and neutralises spreadsheet formula injection:
 * strings starting with = + - @ (or tab/CR) get a leading apostrophe.
 * Numbers are left untouched so numeric columns stay numeric.
 */
export function csvSafeCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
