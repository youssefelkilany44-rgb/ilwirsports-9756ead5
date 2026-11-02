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
import { isPromotionalPushCategory } from "@/lib/campaign-delivery-policy";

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
      token_tail: string;
      ok: boolean;
      error: string | null;
      created_at: string;
    }>) {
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
      .select(
        "id,user_id,token_tail,platform,category,title,source,ok,status_code,error,invalid_token,created_at",
      )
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

      const { data: tokens } = await supabaseAdmin
        .from("fcm_tokens")
        .select("id,user_id,token,platform")
        .in("id", data.ids);
      const rows = (tokens ?? []) as Array<{
        id: string;
        user_id: string;
        token: string;
        platform: string | null;
      }>;

      const results: Array<{ id: string; ok: boolean; error?: string | null }> = [];
      const attemptRows: Array<Record<string, unknown>> = [];
      for (const r of rows) {
        const res = await sendFcmMessage({
          token: r.token,
          title: "ILWIR diagnostics",
          body: "Admin probe — verifying delivery.",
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
        if (res.invalidToken) {
          await supabaseAdmin.from("fcm_tokens").delete().eq("token", r.token);
        }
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
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      retried: number;
      ok: number;
      failed: number;
      missingToken: number;
      results: Array<{ id: string; ok: boolean; error?: string | null }>;
    }> => {
      await assertAdmin(context);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { sendFcmMessage } = await import("@/lib/fcm.server");

      const { data: attempts } = await supabaseAdmin
        .from("push_dispatch_attempts")
        .select("id,user_id,token_tail,title,category")
        .in("id", data.ids);
      const rows = (attempts ?? []) as Array<{
        id: string;
        user_id: string;
        token_tail: string;
        title: string | null;
        category: string | null;
      }>;

      let missing = 0;
      let retried = 0;
      const results: Array<{ id: string; ok: boolean; error?: string | null }> = [];
      const attemptLogs: Array<Record<string, unknown>> = [];
      for (const a of rows) {
        // Attempt rows do not retain the original campaign/event id, so an
        // admin retry cannot safely reuse the durable recipient reservation.
        // Never let diagnostics replay promotional traffic around that cap.
        if (isPromotionalPushCategory(a.category)) {
          results.push({
            id: a.id,
            ok: false,
            error: "Promotional retry is blocked here; use the original campaign dispatch so recipient caps can be checked.",
          });
          continue;
        }

        const { data: tks } = await supabaseAdmin
          .from("fcm_tokens")
          .select("token,platform")
          .eq("user_id", a.user_id)
          .like("token", `%${a.token_tail}`)
          .limit(1);
        const tk = (tks ?? [])[0] as { token: string; platform: string | null } | undefined;
        if (!tk) {
          missing += 1;
          results.push({ id: a.id, ok: false, error: "token_not_registered" });
          continue;
        }
        const res = await sendFcmMessage({
          token: tk.token,
          title: a.title ?? "ILWIR notification",
          body: "Retry from admin diagnostics.",
          category: a.category ?? "system",
        });
        retried++;
        results.push({ id: a.id, ok: res.ok, error: res.error ?? null });
        attemptLogs.push({
          user_id: a.user_id,
          token_tail: a.token_tail,
          platform: tk.platform,
          category: a.category ?? "system",
          title: a.title,
          source: "admin.retry",
          ok: res.ok,
          status_code: res.status ?? null,
          error: res.error ? String(res.error).slice(0, 400) : null,
          invalid_token: !!res.invalidToken,
        });
        if (res.invalidToken) {
          await supabaseAdmin.from("fcm_tokens").delete().eq("token", tk.token);
        }
      }
      if (attemptLogs.length > 0) {
        await supabaseAdmin
          .from("push_dispatch_attempts")
          .insert(attemptLogs as never)
          .then(
            () => undefined,
            () => undefined,
          );
      }
      return {
        retried,
        ok: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
        missingToken: missing,
        results,
      };
    },
  );

/**
 * Admin "Test FCM dispatch": call /api/public/push-dispatch with the
 * canonical Bearer <cron_secret> that pg_cron uses. Returns the HTTP
 * status + parsed body so the UI can surface it verbatim.
 */
export const testPushDispatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({
      context,
    }): Promise<{
      ok: boolean;
      status: number;
      body: string;
      endpoint: string;
      secretPresent: boolean;
      error?: string;
    }> => {
      await assertAdmin(context);
      const { getCronSecret } = await import("@/lib/cron-auth.server");
      const secret = await getCronSecret();
      const origin =
        process.env.APP_ORIGIN || process.env.PUBLIC_ORIGIN || "https://ilwirsports.app";
      const endpoint = `${origin.replace(/\/$/, "")}/api/public/push-dispatch`;
      if (!secret) {
        return {
          ok: false,
          status: 0,
          body: "",
          endpoint,
          secretPresent: false,
          error: "cron_secret missing in vault",
        };
      }
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            authorization: `Bearer ${secret}`,
            "content-type": "application/json",
          },
        });
        const text = await res.text();
        return {
          ok: res.ok,
          status: res.status,
          body: text,
          endpoint,
          secretPresent: true,
        };
      } catch (e) {
        return {
          ok: false,
          status: 0,
          body: "",
          endpoint,
          secretPresent: true,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },
  );
