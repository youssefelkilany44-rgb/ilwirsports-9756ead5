/**
 * CSV serialisation for the admin exports.
 *
 * Every admin export writes values that other people control: a session title, a
 * product title, a display name, a host's free-text reason, an error message from
 * a service worker. CSV quoting alone does not stop those values from being
 * executed: a cell that begins with =, +, - or @ is a formula to Excel,
 * LibreOffice and Google Sheets, so a title of `=HYPERLINK("https://x","click")`
 * runs when staff open the file.
 *
 * csvCell() quotes for CSV syntax and neutralises formula leaders by prefixing a
 * single quote, which spreadsheets read as literal text. Every CSV download in
 * this app builds its cells through here.
 */
const FORMULA_LEAD = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_LEAD.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvRow(values: readonly unknown[]): string {
  return values.map(csvCell).join(",");
}
