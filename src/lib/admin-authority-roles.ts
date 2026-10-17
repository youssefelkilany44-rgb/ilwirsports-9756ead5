// 021 FR-012 — the admin authority set, in a PURE module with no server imports so the
// browser (use-is-admin) and the server (require-admin.server) read the SAME list.
// admin implies super_admin via the has_role superset (021 T009).
import type { Database } from "@/integrations/supabase/types";

/** A value of the generated app_role enum. Typing against it lets tsc verify membership. */
export type AppRole = Database["public"]["Enums"]["app_role"];

/** Typed against the enum: a misspelled or removed role is a compile error, not a silent gap. */
export const ADMIN_AUTHORITY_ROLES: readonly AppRole[] = ["admin", "super_admin"] satisfies readonly AppRole[];
