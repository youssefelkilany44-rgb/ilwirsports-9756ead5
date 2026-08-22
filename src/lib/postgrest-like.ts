/**
 * Safe free-text → PostgREST filter VALUE.
 *
 * PostgREST `.or("col.ilike.<value>,...")` uses `,` to separate OR conditions
 * and `(` `)` to group / delimit `in` lists, while `%` `_` are SQL LIKE
 * wildcards. Interpolating raw user input into that string lets a searcher
 * inject extra filter clauses — e.g. the query `x,id.eq.<uuid>` turns
 * `display_name.ilike.%x,id.eq.<uuid>%` into TWO OR conditions, widening or
 * redirecting the filter (a PostgREST filter-injection).
 *
 * `sanitizeLikeValue` closes that hole for a name/handle search:
 *   1. neutralize the PostgREST structural delimiters `, ( )` (a person's
 *      name never needs them for search) by collapsing to a space;
 *   2. escape the LIKE wildcards `% _` and backslash so they match literally.
 *
 * `.` and `:` are intentionally kept — inside a filter VALUE they are literal
 * (PostgREST splits `col.op.value` on the first two dots only), so they are
 * safe and legitimate in names/handles.
 */
export function sanitizeLikeValue(raw: string): string {
  return raw
    .replace(/[,()]/g, " ")
    .replace(/[%_\\]/g, (m) => `\\${m}`)
    .replace(/\s+/g, " ")
    .trim();
}

/** Wrap sanitized input as a `%contains%` LIKE pattern. */
export function likeContains(raw: string): string {
  return `%${sanitizeLikeValue(raw)}%`;
}
