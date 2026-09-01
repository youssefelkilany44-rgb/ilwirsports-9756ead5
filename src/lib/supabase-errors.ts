/**
 * Reading Postgres error codes, in one place.
 *
 * Extracted from clubs.functions.ts so club-sections.ts can classify a read
 * without importing the module that imports it back. Behaviour is unchanged,
 * and clubs.functions.ts still re-exports `isMissingRelation` so every existing
 * caller and its guard test keep their import path.
 */

/**
 * True when Postgres rejected the query because the relation or column has not
 * shipped yet — 42P01 undefined_table, 42703 undefined_column.
 *
 * Migrations here are applied by hand by the owner after a deploy, so there is
 * always a window where the code knows about a table the database does not.
 * A read in that window should degrade to "nothing here", never to an error,
 * because to a visitor an empty sponsor board and an unshipped one look the
 * same. Writes must still fail loudly — silently discarding a save would be a
 * different and worse bug.
 */
export function isMissingRelation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42P01" || code === "42703";
}

/**
 * True when PostgREST rejected the read because a declared relationship is
 * missing — PGRST200 (relationship error). This is the FK-pending window: the
 * code embeds `profiles:profiles(...)` but the owner has not applied the
 * migration that declares the foreign key yet. PostgREST resolves embeds
 * through *declared* FKs, so until M1 lands the embed is rejected wholesale.
 *
 * PGRST200 is neither 42P01 nor 42703, so `isMissingRelation` returns false —
 * without this classifier the section renders a red `failed` where an honest
 * `unshipped` belongs (contracts C2 row 4, spec B1).
 */
export function isMissingForeignKey(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "PGRST200";
}

/**
 * True when the read was rejected for a reason that is NOT an unshipped
 * migration — permission denied, a constraint, the network. These must reach
 * the viewer as "couldn't load", never as an empty list (Principle V).
 */
export function isRealReadFailure(error: unknown): boolean {
  return !!error && !isMissingRelation(error) && !isMissingForeignKey(error);
}
