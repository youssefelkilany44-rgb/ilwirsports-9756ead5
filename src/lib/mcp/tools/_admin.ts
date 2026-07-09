import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ToolContext } from "@lovable.dev/mcp-js";

export function supabaseForUser(ctx: ToolContext): SupabaseClient {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAdmin(ctx: ToolContext) {
  if (!ctx.isAuthenticated()) return { ok: false as const, error: "Not authenticated" };
  const sb = supabaseForUser(ctx);
  const { data, error } = await sb.rpc("has_role", {
    _user_id: ctx.getUserId(),
    _role: "admin",
  });
  if (error) return { ok: false as const, error: error.message };
  if (!data) return { ok: false as const, error: "Admin access required" };
  return { ok: true as const, userId: ctx.getUserId() as string };
}

export function errorResult(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

export function jsonResult(payload: unknown, structuredKey?: string) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: structuredKey ? { [structuredKey]: payload } : (payload as any),
  };
}
