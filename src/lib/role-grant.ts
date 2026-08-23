/**
 * Pure helpers for staff-role grants.
 *
 * `user_roles` carries `unique (user_id, role)` (migration 20260510100008), so a
 * plain INSERT of a role someone already holds raises Postgres 23505 and the raw
 * constraint text ("duplicate key value violates unique constraint
 * "user_roles_user_id_role_key"") reaches the admin's toast. Granting a role that
 * is already held is not an error — it is a no-op with the same end state, so the
 * write is done as an ON CONFLICT DO NOTHING upsert and the outcome is classified
 * from what actually came back.
 *
 * Kept side-effect-free so the classification is unit-testable without a database:
 * with `ignoreDuplicates: true` PostgREST returns ONLY rows it really inserted, so
 * an empty result means the row was already there.
 */

export type RoleGrantOutcome = "granted" | "already_had_role";

export function classifyGrantOutcome(insertedRows: Array<unknown> | null | undefined): RoleGrantOutcome {
  return insertedRows && insertedRows.length > 0 ? "granted" : "already_had_role";
}

/** Message shown to the admin after a grant. Never leaks database text. */
export function grantOutcomeMessage(outcome: RoleGrantOutcome, role: string): string {
  return outcome === "granted"
    ? `${role} role granted`
    : `That account already has the ${role} role`;
}
