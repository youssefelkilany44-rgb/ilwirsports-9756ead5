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

/**
 * For human-facing spreadsheet CSV downloads (NOT machine-readable shopping feeds).
 * RFC-quote every text cell, double embedded quotes, and prefix Excel-sensitive
 * formulas with a TAB inside the quoted field. Preserve number inputs as numbers.
 * No universal mitigation works in every spreadsheet; test Excel save/reopen
 * independently when a real spreadsheet client is available.
 */
export function csvSpreadsheetCell(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  let text = value === null || value === undefined ? "" : String(value);
  // eslint-disable-next-line no-control-regex -- the leading control range is the spreadsheet attack surface.
  const formulaAfterWhitespace = /^[\u0000-\u0020\u200B-\u200F\u2060\uFEFF]*[=+\-@＝＋－＠]/u;
  // eslint-disable-next-line no-control-regex -- control-prefix hardening covers CR/LF/tab and NUL.
  const leadingControl = /^[\u0000-\u001F\u007F]/u;
  if (formulaAfterWhitespace.test(text) || leadingControl.test(text)) text = `\t${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
