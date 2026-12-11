// Shared case-sensitive PostgreSQL ARE / JS regex: explicit ASCII case and
// word characters avoid locale-dependent case folding and word boundaries.
// The whitespace list is the ECMAScript trim set, including NBSP and BOM.
const WORD = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
const SPACE =
  "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
const boundary = `(^|[^${WORD}])`;
const endBoundary = `([^${WORD}]|$)`;
const white = `[${SPACE}]*`;
// The [qa] marker must be a leading token: a title that merely contains "[qa]"
// mid-string ("Evening [qa] football") is a real session, not a QA row. The same
// rule runs against products, articles, clubs, leagues and tournaments, so a
// substring match here would archive real catalogue rows.
// The final branch matches "QA Team Sheet Series Test", not "QATAR Cup" or
// "Qatar League": QA must be followed immediately by a non-word character or end of string.
export const SESSION_QA_POSTGRES_PATTERN = `^${white}\\[[qQ][aA]\\]|${boundary}[qQ][aA]-|${boundary}[pP][rR][oO][bB][eE]${endBoundary}|^${white}[kK][lL][kK][lL][kK][kK]${white}$|^${white}[kK][lL][lL]+${white}$|^${white}[qQ][aA]${endBoundary}`;
export const SESSION_QA_TITLE_PATTERN = new RegExp(SESSION_QA_POSTGRES_PATTERN);

export function isQaSessionTitle(title: unknown): boolean {
  return typeof title === "string" && SESSION_QA_TITLE_PATTERN.test(title);
}

export function isQaSessionRow(
  row: { title?: unknown; is_qa?: unknown; qa?: unknown } | null | undefined,
): boolean {
  return !!row && (row.is_qa === true || row.qa === true || isQaSessionTitle(row.title));
}
