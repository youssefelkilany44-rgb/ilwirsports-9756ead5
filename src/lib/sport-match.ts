/**
 * Shared sport matching for the MCP discovery connectors (find_clubs,
 * find_sessions). Pure — no Supabase, no network — so the matching rule the
 * connectors enforce is unit-testable without credentials.
 *
 * Rule: an exact slug hit wins; otherwise the query matches when it appears
 * inside the sport name (case-insensitive). A null row never matches — an
 * unresolved `sports` embed must not silently pass a sport filter.
 */
export type SportRow = {
  slug?: string | null;
  name?: string | null;
};

export function normalizeSportQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function sportRowMatches(row: SportRow | null | undefined, query: string): boolean {
  if (!row) return false;
  const q = normalizeSportQuery(query);
  if (!q) return false;
  if ((row.slug ?? "").toLowerCase() === q) return true;
  return (row.name ?? "").toLowerCase().includes(q);
}
