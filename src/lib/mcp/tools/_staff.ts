/**
 * Staff authorization guard for MCP tools.
 *
 * Mirrors the contract and error shape of requireAdmin in `_admin.ts:34-60`:
 *   - AdminGuard: { ok: true; userId: string } | { ok: false; code: "unauthenticated" | "role_check_failed" | "forbidden"; error: string }
 *   - requireAdmin: checks "admin" role via has_role RPC
 *   - guardError: formats { ok: false } into standard MCP isError response
 *
 * Design decisions (005 spec §2.3 / rules 1-4):
 *   1. Explicit role list: takes `roles: readonly string[]` and checks membership.
 *      Never assumes role hierarchy (e.g. super_admin -> admin) because whether
 *      has_role is exact-match or hierarchical is unproven at the storage layer.
 *   2. Fail closed: any RPC error returns `role_check_failed` immediately.
 *   3. Strict validation: returns the first matching role on success.
 */

import type { ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./_admin";
export { COMPETITION_ROLES } from "@/lib/competition-roles";

export type StaffGuard =
  | { ok: true; userId: string; role: string }
  | { ok: false; code: "unauthenticated" | "role_check_failed" | "forbidden"; error: string };

/** The 5 canonical staff roles recognised by is_staff() in Postgres */
export const STAFF_ROLES = [
  "admin",
  "super_admin",
  "moderator",
  "store_manager",
  "tournament_manager",
] as const;

export const STORE_ROLES = ["admin", "super_admin", "store_manager"] as const;

export async function requireStaff(
  ctx: ToolContext,
  roles: readonly string[] = STAFF_ROLES,
): Promise<StaffGuard> {
  if (!ctx.isAuthenticated()) {
    return {
      ok: false,
      code: "unauthenticated",
      error: "Not authenticated — sign in as staff to use this tool.",
    };
  }

  const userId = ctx.getUserId();
  if (typeof userId !== "string" || !userId.trim() || !ctx.getToken()) {
    return {
      ok: false,
      code: "unauthenticated",
      error: "Not authenticated: verified user and token required.",
    };
  }
  const unavailable = {
    ok: false,
    code: "role_check_failed",
    error: "Could not verify staff role.",
  } as const;
  try {
    const sb = supabaseForUser(ctx);
    for (const r of roles) {
      const { data, error } = await sb.rpc("has_role", { _user_id: userId, _role: r });
      if (error !== null || typeof data !== "boolean") return unavailable;
      if (data === true) return { ok: true, userId, role: r };
    }
    return {
      ok: false,
      code: "forbidden",
      error: "Staff access required: restricted to authorized staff roles.",
    };
  } catch {
    return unavailable;
  }
}

export function guardStaffError(g: StaffGuard) {
  const err = g as Extract<StaffGuard, { ok: false }>;
  return {
    content: [{ type: "text" as const, text: `[${err.code}] ${err.error}` }],
    structuredContent: { error: { code: err.code, message: err.error } },
    isError: true,
  };
}
