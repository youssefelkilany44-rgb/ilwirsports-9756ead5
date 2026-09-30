/**
 * Quote a value for use inside a PostgREST `.or()` / logic-tree filter.
 * Double-quoting makes `,` `.` `(` `)` `:` literal; backslash and `"` are escaped.
 */
export function pgrstQuote(value: string): string {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
