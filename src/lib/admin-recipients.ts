/**
 * 021 FR-013 — pure recipient logic, shared by the server lookup and the tests.
 * Kept free of any server import so it can be unit-tested directly.
 */
// One source of truth for the admin set: re-exported, never redefined here.
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
export { ADMIN_AUTHORITY_ROLES };

export function dedupeAdminRecipients(rows: ReadonlyArray<{ user_id: string; role: string }>): string[] {
  const allowed = new Set<string>(ADMIN_AUTHORITY_ROLES);
  const seen = new Set<string>();
  for (const row of rows) {
    if (allowed.has(row.role)) seen.add(row.user_id);
  }
  return [...seen];
}
