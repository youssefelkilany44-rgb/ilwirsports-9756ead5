/**
 * The tables the Import Audit screen counts, and what that screen is allowed to
 * ask of each one.
 *
 * Two constraints here come from the database, not from taste:
 *
 * - `profiles` is readable only through column-level grants — migration
 *   `20260911055745` revokes table-level SELECT and re-grants a named column
 *   list. `select=*` expands to columns that were not granted and PostgREST
 *   answers 403, so the count must name a granted column.
 * - `club_members`, `prayer_logs` and `user_deen_settings` have no `created_at`
 *   column. Ordering by it answers 400 and logs a console error on every visit,
 *   so the batch detector must skip them instead of probing.
 */
export type AuditTable = {
  table: string;
  expected: number;
  conflict: string;
  notes: string;
  /** Column the count selects. Defaults to "*", which is fine where all columns are granted. */
  countBy?: string;
  /** false when the table has no created_at column. */
  hasCreatedAt?: boolean;
};

export const AUDIT_TABLES: AuditTable[] = [
  { table: "sports", expected: 11, conflict: "DO NOTHING", notes: "Reference data" },
  { table: "shipping_rates", expected: 2, conflict: "DO NOTHING", notes: "Reference data" },
  {
    table: "sponsors",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Logo URL remapped to new bucket",
  },
  { table: "duas", expected: 6, conflict: "DO NOTHING", notes: "Reference data" },
  {
    table: "profiles",
    expected: 1,
    conflict: "DO UPDATE",
    notes: "Merged with handle_new_user row",
    countBy: "id",
  },
  {
    table: "user_roles",
    expected: 2,
    conflict: "DO NOTHING",
    notes: "user + admin (auto-user deduped)",
  },
  { table: "user_sports", expected: 4, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "carts", expected: 1, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  {
    table: "clubs",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Owner remapped; trigger created member",
  },
  {
    table: "club_members",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Auto-created by clubs_after_insert",
    hasCreatedAt: false,
  },
  { table: "gallery_albums", expected: 3, conflict: "DO NOTHING", notes: "created_by remapped" },
  {
    table: "prayer_logs",
    expected: 5,
    conflict: "DO NOTHING",
    notes: "User-scoped, remapped uid",
    hasCreatedAt: false,
  },
  {
    table: "user_deen_settings",
    expected: 1,
    conflict: "DO UPDATE",
    notes: "Upserted by user_id",
    hasCreatedAt: false,
  },
  {
    table: "dua_bookmarks",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "User-scoped, remapped uid",
  },
  { table: "tournaments", expected: 1, conflict: "DO NOTHING", notes: "created_by remapped" },
  { table: "tournament_teams", expected: 1, conflict: "DO NOTHING", notes: "captain_id remapped" },
  {
    table: "analytics_events",
    expected: 35,
    conflict: "DO NOTHING",
    notes: "Imported after initial pass",
  },
];

/** The column a count query selects. */
export function countColumn(t: AuditTable): string {
  return t.countBy ?? "*";
}

/** Tables the batch detector may order by created_at. */
export function tablesWithCreatedAt(): AuditTable[] {
  return AUDIT_TABLES.filter((t) => t.hasCreatedAt !== false);
}
