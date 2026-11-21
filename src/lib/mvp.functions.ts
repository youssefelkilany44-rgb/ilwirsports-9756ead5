import { authoritativeMvpXp } from "@/lib/session-recap-activity.functions";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { throwFriendlyDataError } from "@/lib/data-errors";

export const MVP_CATEGORIES = [
  "mvp",
  "leadership",
  "workrate",
  "respect",
  "most_improved",
  "brotherhood",
] as const;
export type MvpCategory = (typeof MVP_CATEGORIES)[number];

const CategorySchema = z.enum(MVP_CATEGORIES);

/** Public: list awards for a session (anyone who can see the session). */
export const getSessionMvpAwards = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("session_mvp_awards")
      .select("id,session_id,user_id,category,reason,created_at,ai_suggested")
      .eq("session_id", data.session_id);
    if (error) throwFriendlyDataError("session_mvp_awards", error);

    const userIds = Array.from(new Set((rows ?? []).map((r: any) => r.user_id)));
    const profiles: Record<string, { display_name: string | null; avatar_url: string | null }> = {};
    if (userIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", userIds);
      for (const p of profs ?? []) {
        profiles[(p as any).id] = {
          display_name: (p as any).display_name ?? null,
          avatar_url: (p as any).avatar_url ?? null,
        };
      }
    }

    const visibleSession = await supabase.from("sessions").select("id").eq("id", data.session_id).maybeSingle();
    if (visibleSession.error || !visibleSession.data) throw new Error("mvp_session_unavailable");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ledger = await supabaseAdmin.from("xp_events").select("user_id,reason,ref_type,amount")
      .eq("ref_id", data.session_id).in("ref_type", ["match", "mvp_win"]).limit(1001);
    if (ledger.error || !ledger.data || ledger.data.length >= 1001) throw new Error("mvp_ledger_unavailable");
    return {
      awards: (rows ?? []).map((r: any) => ({
        xp: r.category === "mvp" ? authoritativeMvpXp(ledger.data.filter((x: any) => x.user_id === r.user_id)) : null,
        ...r,
        profile: profiles[r.user_id] ?? { display_name: null, avatar_url: null },
      })),
    };
  });

/** Host-only: get ranked candidate suggestions. */
export const getMvpSuggestions = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw sessErr;
    if (!sess || sess.host_id !== userId) throw new Error("Host only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any).rpc("suggest_mvp_candidates", {
      _session_id: data.session_id,
    });
    if (error) throw error;
    return { candidates: rows ?? [] };
  });

/** Host-only: award a category to a player. */
export const awardSessionMvp = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        user_id: z.string().uuid(),
        category: CategorySchema,
        reason: z.string().max(280).optional(),
        ai_suggested: z.boolean().optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    // The session MVP is settled by the 48-hour system ballot. Other honour
    // categories remain host-awardable; the legacy 'mvp' route must not
    // override the electorate or the automatic resolver.
    if (data.category === "mvp") throw new Error("session_mvp_system_vote_only");
    const { supabase } = context as any;
    const { data: awardId, error } = await supabase.rpc("award_session_mvp", {
      _session_id: data.session_id,
      _user_id: data.user_id,
      _category: data.category,
      _reason: data.reason ?? null,
      _ai_suggested: data.ai_suggested ?? false,
    });
    if (error) throw error;
    try {
      const { data: sess } = await supabase
        .from("sessions")
        .select("title")
        .eq("id", data.session_id)
        .maybeSingle();
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [data.user_id],
        category: "achievements",
        title: `🏆 You were awarded ${data.category.replace(/_/g, " ")}`,
        body: (sess as any)?.title ?? "Your host recognised your performance.",
        url: `/sessions/${data.session_id}`,
        source: "mvp.awardSessionMvp",
        event: "session_mvp_awarded",
        dedupeKey: `mvp_award:${awardId}`,
      });
    } catch (e) {
      console.warn("[awardSessionMvp] notify failed", (e as Error).message);
    }
    return { award_id: awardId as string };
  });

/** Host-only: revoke an award (within 24h). */
export const revokeSessionMvp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ award_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { data: res, error } = await supabase.rpc("revoke_session_mvp", {
      _award_id: data.award_id,
    });
    if (error) throw error;
    return { ok: res === true };
  });

/** Host-only: record which candidate set was shown (fairness audit). */
export const logMvpSuggestionView = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        candidate_ids: z.array(z.string().uuid()).max(50),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { error } = await supabase.rpc("log_mvp_suggestion_view", {
      _session_id: data.session_id,
      _candidate_ids: data.candidate_ids,
    });
    if (error) throw error;
    return { ok: true };
  });

/** Public: MVP history for a player. */
export const getUserMvpHistory = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({ user_id: z.string().uuid(), limit: z.number().int().min(1).max(100).optional() })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    // Lock the history to the same canonical slice as the profile headline
    // count (profile.functions.ts filters category='mvp'). Both insert sites
    // only ever write category='mvp' today, but filtering here keeps the list
    // and the headline count identical even if the table gains other
    // categories later — no silent drift between "3 MVPs" and the list shown.
    const { data: rows, error } = await supabase
      .from("session_mvp_awards")
      .select("id,session_id,category,reason,created_at,ai_suggested")
      .eq("user_id", data.user_id)
      .eq("category", "mvp")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 30);
    if (error) throwFriendlyDataError("session_mvp_awards", error);

    const sids = Array.from(new Set((rows ?? []).map((r: any) => r.session_id)));
    const sessions: Record<string, { title: string | null; start_at: string | null }> = {};
    if (sids.length) {
      const { data: ss } = await supabase
        .from("sessions")
        .select("id,title,start_at")
        .in("id", sids);
      for (const s of ss ?? []) {
        sessions[(s as any).id] = {
          title: (s as any).title ?? null,
          start_at: (s as any).start_at ?? null,
        };
      }
    }
    return {
      awards: (rows ?? []).map((r: any) => ({
        ...r,
        session: sessions[r.session_id] ?? { title: null, start_at: null },
      })),
    };
  });

/** Admin-only: MVP audit log with filters + free-text search. */
export const getMvpAuditLog = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        limit: z.number().int().min(1).max(500).optional(),
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
        category: CategorySchema.optional(),
        action: z.enum(["award", "revoke", "suggestions_view"]).optional(),
        host_id: z.string().uuid().optional(),
        target_user_id: z.string().uuid().optional(),
        q: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: staff } = await supabase.rpc("is_staff", { _uid: userId });
    if (!staff) throw new Error("Admin access required");

    let q = supabase
      .from("mvp_audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 200);

    if (data.from) q = q.gte("created_at", data.from);
    if (data.to) q = q.lte("created_at", data.to);
    if (data.category) q = q.eq("category", data.category);
    if (data.action) q = q.eq("action", data.action);
    if (data.host_id) q = q.eq("actor_id", data.host_id);
    if (data.target_user_id) q = q.eq("target_user_id", data.target_user_id);

    const { data: rows, error } = await q;
    if (error) throw error;

    const userIds = new Set<string>();
    const sessionIds = new Set<string>();
    for (const r of rows ?? []) {
      if (r.actor_id) userIds.add(r.actor_id);
      if (r.target_user_id) userIds.add(r.target_user_id);
      if (r.session_id) sessionIds.add(r.session_id);
    }

    const [{ data: profs }, { data: sess }] = await Promise.all([
      userIds.size
        ? supabase
            .from("profiles")
            .select("id,display_name,avatar_url")
            .in("id", Array.from(userIds))
        : Promise.resolve({ data: [] as any[] }),
      sessionIds.size
        ? supabase.from("sessions").select("id,title,start_at").in("id", Array.from(sessionIds))
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const profileMap: Record<string, any> = {};
    for (const p of profs ?? []) profileMap[(p as any).id] = p;
    const sessionMap: Record<string, any> = {};
    for (const s of sess ?? []) sessionMap[(s as any).id] = s;

    let entries = (rows ?? []).map((r: any) => ({
      ...r,
      actor: r.actor_id ? (profileMap[r.actor_id] ?? null) : null,
      target: r.target_user_id ? (profileMap[r.target_user_id] ?? null) : null,
      session: r.session_id ? (sessionMap[r.session_id] ?? null) : null,
    }));

    if (data.q && data.q.trim()) {
      const needle = data.q.trim().toLowerCase();
      entries = entries.filter((e: any) => {
        const hay = [
          e.actor?.display_name,
          e.target?.display_name,
          e.session?.title,
          e.reason,
          e.category,
          e.action,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(needle);
      });
    }

    return { entries };
  });

/** Admin-only: search profiles for audit filter pickers. */
export const searchProfilesForAudit = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ q: z.string().min(1).max(80) }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: staff } = await supabase.rpc("is_staff", { _uid: userId });
    if (!staff) throw new Error("Admin access required");
    const { data: rows, error } = await supabase
      .from("profiles")
      .select("id,display_name,avatar_url")
      .ilike("display_name", `%${data.q}%`)
      .limit(10);
    if (error) throw error;
    return { profiles: rows ?? [] };
  });
