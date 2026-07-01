/**
 * Admin push diagnostics — server functions.
 *
 * Two reads, both admin-only:
 *   - listUserFcmTokens: recent fcm_tokens rows with their most recent
 *     dispatch attempt (used to render "currently valid" — a token is
 *     considered valid while it's still present in fcm_tokens; invalid
 *     tokens are auto-deleted by push-dispatch on FCM UNREGISTERED /
 *     INVALID_ARGUMENT).
 *   - listPushDispatchAttempts: last N attempts across all users, with
 *     token tail, platform, category, ok/failed, status, and reason.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(ctx: unknown) {
  const c = ctx as { supabase: { rpc: (name: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: boolean | null; error: unknown }> }; userId: string };
  const { data, error } = await c.supabase.rpc("has_role", { _user_id: c.userId, _role: "admin" });
  if (error || !data) throw new Error("Forbidden");
}

export type AdminTokenRow = {
  id: string;
  user_id: string;
  handle: string | null;
  display_name: string | null;
  token_tail: string;
  platform: string;
  user_agent: string | null;
  last_seen_at: string;
  created_at: string;
  valid: boolean;
  last_attempt_at: string | null;
  last_attempt_ok: boolean | null;
  last_attempt_error: string | null;
};

export type AdminAttemptRow = {
  id: string;
  user_id: string;
  handle: string | null;
  token_tail: string;
  platform: string | null;
  category: string | null;
  title: string | null;
  source: string | null;
  ok: boolean;
  status_code: number | null;
  error: string | null;
  invalid_token: boolean;
  created_at: string;
};

export const listUserFcmTokens = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminTokenRow[]> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: tokens } = await supabaseAdmin
      .from("fcm_tokens")
      .select("id,user_id,token,platform,user_agent,last_seen_at,created_at")
      .order("last_seen_at", { ascending: false })
      .limit(200);

    const rows = (tokens ?? []) as Array<{
      id: string; user_id: string; token: string; platform: string;
      user_agent: string | null; last_seen_at: string; created_at: string;
    }>;
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const tails = rows.map((r) => r.token.slice(-12));

    const [{ data: profiles }, { data: attempts }] = await Promise.all([
      supabaseAdmin.from("profiles").select("id,username,display_name").in("id", userIds),
      supabaseAdmin
        .from("push_dispatch_attempts")
        .select("token_tail,ok,error,created_at")
        .in("token_tail", tails)
        .order("created_at", { ascending: false })
        .limit(600),
    ]);

    const pmap = new Map(
      ((profiles ?? []) as Array<{ id: string; username: string | null; display_name: string | null }>)
        .map((p) => [p.id, p]),
    );
    const latestByTail = new Map<string, { ok: boolean; error: string | null; created_at: string }>();
    for (const a of (attempts ?? []) as Array<{ token_tail: string; ok: boolean; error: string | null; created_at: string }>) {
      if (!latestByTail.has(a.token_tail)) latestByTail.set(a.token_tail, a);
    }

    return rows.map((r) => {
      const p = pmap.get(r.user_id);
      const last = latestByTail.get(r.token.slice(-12)) ?? null;
      return {
        id: r.id,
        user_id: r.user_id,
        handle: p?.username ?? null,
        display_name: p?.display_name ?? null,
        token_tail: r.token.slice(-12),
        platform: r.platform,
        user_agent: r.user_agent,
        last_seen_at: r.last_seen_at,
        created_at: r.created_at,
        // Token is still in fcm_tokens → treated as valid (invalid tokens
        // are auto-deleted by push-dispatch when FCM returns UNREGISTERED).
        valid: true,
        last_attempt_at: last?.created_at ?? null,
        last_attempt_ok: last?.ok ?? null,
        last_attempt_error: last?.error ?? null,
      };
    });
  });

export const listPushDispatchAttempts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const v = (raw ?? {}) as { limit?: number; onlyFailed?: boolean };
    return {
      limit: Math.min(Math.max(Number(v.limit ?? 100), 1), 500),
      onlyFailed: !!v.onlyFailed,
    };
  })
  .handler(async ({ data, context }): Promise<AdminAttemptRow[]> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let q = supabaseAdmin
      .from("push_dispatch_attempts")
      .select("id,user_id,token_tail,platform,category,title,source,ok,status_code,error,invalid_token,created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.onlyFailed) q = q.eq("ok", false);

    const { data: attempts } = await q;
    const rows = (attempts ?? []) as Array<Omit<AdminAttemptRow, "handle">>;
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id,username")
      .in("id", userIds);
    const pmap = new Map(
      ((profiles ?? []) as Array<{ id: string; username: string | null }>).map((p) => [p.id, p.username]),
    );
    return rows.map((r) => ({ ...r, handle: pmap.get(r.user_id) ?? null }));
  });
