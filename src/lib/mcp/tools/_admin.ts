import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ToolContext } from "@lovable.dev/mcp-js";

export function supabaseForUser(ctx: ToolContext): SupabaseClient {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Service-role client for admin-only tools. Bypasses RLS entirely — callers
 * MUST have passed `requireAdmin` first. Never expose to unauthenticated tools.
 */
export function supabaseServiceRole(): SupabaseClient {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Strict admin guard. Returns a normalized error object with a code so MCP
 * clients (and the admin UI wrapping these tools) can distinguish the reason
 * a call failed rather than parsing free-form English.
 *
 *   - `unauthenticated` — no bearer token / expired session
 *   - `role_check_failed` — the has_role RPC threw (RLS misconfig, etc.)
 *   - `forbidden` — the caller signed in but is not an admin
 */
export type AdminGuard =
  | { ok: true; userId: string }
  | { ok: false; code: "unauthenticated" | "role_check_failed" | "forbidden"; error: string };

export async function requireAdmin(ctx: ToolContext): Promise<AdminGuard> {
  if (!ctx.isAuthenticated()) {
    return {
      ok: false,
      code: "unauthenticated",
      error: "Not authenticated — sign in as an admin to use this tool.",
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
    error: "Could not verify admin role.",
  } as const;
  try {
    const sb = supabaseForUser(ctx);
    for (const role of ["admin", "super_admin"] as const) {
      const { data, error } = await sb.rpc("has_role", { _user_id: userId, _role: role });
      if (error !== null || typeof data !== "boolean") return unavailable;
      if (data === true) return { ok: true, userId };
    }
    return {
      ok: false,
      code: "forbidden",
      error: "Admin access required: restricted to store admins.",
    };
  } catch {
    return unavailable;
  }
}

/**
 * Format an admin-guard failure into an MCP error result with a stable
 * `error.code` in the structured content so clients can react programmatically
 * (e.g. surface a "sign in" CTA on `unauthenticated`).
 */
export function guardError(g: Extract<AdminGuard, { ok: false }>) {
  return {
    content: [{ type: "text" as const, text: `[${g.code}] ${g.error}` }],
    structuredContent: { error: { code: g.code, message: g.error } },
    isError: true,
  };
}

export function errorResult(text: string, code = "tool_error") {
  return {
    content: [{ type: "text" as const, text: `[${code}] ${text}` }],
    structuredContent: { error: { code, message: text } },
    isError: true,
  };
}

export function jsonResult(payload: unknown, structuredKey?: string) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: structuredKey ? { [structuredKey]: payload } : (payload as any),
  };
}
