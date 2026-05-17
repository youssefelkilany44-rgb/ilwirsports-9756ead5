import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    if (error) throw error;

    const userIds = Array.from(new Set((rows ?? []).map((r: any) => r.user_id)));
    let profiles: Record<string, { display_name: string | null; avatar_url: string | null }> = {};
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

    return {
      awards: (rows ?? []).map((r: any) => ({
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
    const { supabase } = context as any;
    const { data: rows, error } = await supabase.rpc("suggest_mvp_candidates", {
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
    const { supabase } = context as any;
    const { data: awardId, error } = await supabase.rpc("award_session_mvp", {
      _session_id: data.session_id,
      _user_id: data.user_id,
      _category: data.category,
      _reason: data.reason ?? null,
      _ai_suggested: data.ai_suggested ?? false,
    });
    if (error) throw error;
    return { award_id: awardId as string };
  });

/** Host-only: revoke an award (within 24h). */
export const revokeSessionMvp = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ award_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { error } = await supabase.rpc("revoke_session_mvp", {
      _award_id: data.award_id,
    });
    if (error) throw error;
    return { ok: true };
  });
