/**
 * Admin push diagnostics — server functions.
 *
 * Two reads, both admin-only:
 *   - listUserFcmTokens: recent fcm_tokens rows with their most recent
 *     historical account/suffix dispatch attempt. A token is
 *     registered while present; only a structured UNREGISTERED
 *     rejection may remove the exact owner/registration version).
 *   - listPushDispatchAttempts: last N attempts across all users, with
 *     token tail, platform, category, ok/failed, status, and reason.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  cleanupRejectedFcmRegistration,
  type FcmRegistration,
} from "@/lib/fcm-registration.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(ctx: unknown) {
  const c = ctx as {
    supabase: {
      rpc: (
        name: "has_role",
        args: { _user_id: string; _role: "admin" },
      ) => Promise<{ data: boolean | null; error: unknown }>;
    };
    userId: string;
  };
  const { data, error } = await c.supabase.rpc("has_role", { _user_id: c.userId, _role: "admin" });
  if (error || data !== true) throw new Error("Forbidden");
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

    const { data: tokens, error: tokensError } = await supabaseAdmin
      .from("fcm_tokens")
      .select("id,user_id,token,platform,user_agent,last_seen_at,created_at")
      .order("last_seen_at", { ascending: false })
      .limit(200);
    if (tokensError || !Array.isArray(tokens))
      throw new Error("Registered devices could not be loaded.");

    const rows = (tokens ?? []) as Array<{
      id: string;
      user_id: string;
      token: string;
      platform: string;
      user_agent: string | null;
      last_seen_at: string;
      created_at: string;
    }>;
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const tails = rows.map((r) => r.token.slice(-12));

    const [{ data: profiles, error: profilesError }, { data: attempts, error: attemptsError }] =
      await Promise.all([
        supabaseAdmin.from("profiles").select("id,username,display_name").in("id", userIds),
        supabaseAdmin
          .from("push_dispatch_attempts")
          .select("user_id,token_tail,ok,error,created_at")
          .in("user_id", userIds)
          .in("token_tail", tails)
          .order("created_at", { ascending: false })
          .limit(600),
      ]);
    if (profilesError || attemptsError || !Array.isArray(profiles) || !Array.isArray(attempts))
      throw new Error("Registration context could not be loaded.");

    const pmap = new Map(
      (
        (profiles ?? []) as Array<{
          id: string;
          username: string | null;
          display_name: string | null;
        }>
      ).map((p) => [p.id, p]),
    );
    const latestByTail = new Map<
      string,
      { ok: boolean; error: string | null; created_at: string }
    >();
    for (const a of (attempts ?? []) as Array<{
      user_id: string;
      token_tail: string;
      ok: boolean;
      error: string | null;
      created_at: string;
    }>) {
      const key = `${a.user_id}:${a.token_tail}`;
      if (!latestByTail.has(key)) latestByTail.set(key, a);
    }

    return rows.map((r) => {
      const p = pmap.get(r.user_id);
      const last = latestByTail.get(`${r.user_id}:${r.token.slice(-12)}`) ?? null;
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
        // Retained compatibility field means registration presence only.
        // Legacy suffix logs cannot prove this registration is reachable.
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
      .select(
        "id,user_id,token_tail,platform,category,title,source,ok,status_code,error,invalid_token,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.onlyFailed) q = q.eq("ok", false);

    const { data: attempts, error: attemptsError } = await q;
    if (attemptsError || !Array.isArray(attempts))
      throw new Error("Historical provider attempts could not be loaded.");
    const rows = (attempts ?? []) as Array<Omit<AdminAttemptRow, "handle">>;
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id,username")
      .in("id", userIds);
    if (profilesError || !Array.isArray(profiles))
      throw new Error("Historical attempt profiles could not be loaded.");
    const pmap = new Map(
      ((profiles ?? []) as Array<{ id: string; username: string | null }>).map((p) => [
        p.id,
        p.username,
      ]),
    );
    return rows.map((r) => ({ ...r, handle: pmap.get(r.user_id) ?? null }));
  });

/** Bulk delete FCM tokens by id. Used by the admin diagnostics bulk-action bar. */
export const bulkDeleteFcmTokens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(raw),
  )
  .handler(async ({ data, context }): Promise<{ deleted: number }> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error, count } = await supabaseAdmin
      .from("fcm_tokens")
      .delete({ count: "exact" })
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    return { deleted: count ?? 0 };
  });

/**
 * Re-run diagnostics for a set of tokens: send a silent low-priority probe
 * push via FCM to each token. Invalid tokens are surfaced as failed attempts
 * (and auto-pruned on the next real send). Returns per-token outcomes.
 */
export const probeFcmTokens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }).parse(raw),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      probed: number;
      ok: number;
      failed: number;
      results: Array<{ id: string; ok: boolean; error?: string | null }>;
    }> => {
      await assertAdmin(context);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { sendFcmMessage } = await import("@/lib/fcm.server");

      const { data: tokens, error: tokenReadError } = await supabaseAdmin
        .from("fcm_tokens")
        .select("id,user_id,token,platform,registration_version")
        .in("id", data.ids)
        .eq("user_id", context.userId);
      if (tokenReadError) throw new Error("Registered devices could not be loaded.");
      const rows = (tokens ?? []) as FcmRegistration[];

      const results: Array<{ id: string; ok: boolean; error?: string | null }> = [];
      const attemptRows: Array<Record<string, unknown>> = [];
      for (const r of rows) {
        const res = await sendFcmMessage({
          token: r.token,
          platform: r.platform ?? undefined,
          title: "ILWIR diagnostics",
          body: "Admin probe — checking provider acceptance.",
          category: "system",
        });
        results.push({ id: r.id, ok: res.ok, error: res.error ?? null });
        attemptRows.push({
          user_id: r.user_id,
          token_tail: r.token.slice(-12),
          platform: r.platform,
          category: "system",
          title: "ILWIR diagnostics",
          source: "admin.probe",
          ok: res.ok,
          status_code: res.status ?? null,
          error: res.error ? String(res.error).slice(0, 400) : null,
          invalid_token: !!res.invalidToken,
        });
        await cleanupRejectedFcmRegistration(r, res);
      }
      if (attemptRows.length > 0) {
        await supabaseAdmin
          .from("push_dispatch_attempts")
          .insert(attemptRows as never)
          .then(
            () => undefined,
            () => undefined,
          );
      }
      return {
        probed: rows.length,
        ok: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
        results,
      };
    },
  );

/**
 * Retry specific failed dispatch attempts. For each attempt row we resolve
 * the still-registered token by (user_id, token_tail) and re-send using the
 * original title/category. Body isn't stored — use a generic retry body.
 */
export const retryDispatchAttempts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }).parse(raw),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    return {
      retried: 0,
      ok: 0,
      failed: 0,
      missingToken: 0,
      blocked: data.ids.length,
      results: data.ids.map((id) => ({
        id,
        ok: false,
        error:
          "This legacy attempt cannot prove its original registration or provider outcome. Review and confirm a new campaign; automatic resend is blocked.",
      })),
    };
  });
