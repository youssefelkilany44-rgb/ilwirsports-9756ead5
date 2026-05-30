import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type TimeBand = "morning" | "afternoon" | "evening" | "late_night";
export const TIME_BANDS: TimeBand[] = ["morning", "afternoon", "evening", "late_night"];
export const SKILL_LEVELS = ["any", "beginner", "intermediate", "advanced"] as const;

export type MyPrefs = {
  favorite_sport_ids: string[];
  skill_level: string;
  preferred_distance_km: number;
  preferred_time_bands: string[];
  barakah_mode: boolean;
} | null;

export type SportLite = { id: string; name: string; slug: string | null };

// Public, no-auth catalog so the prefs sheet can always render the chip list
// even when the auth header hasn't hydrated yet (avoids "no sports loaded").
export const getSportsCatalog = createServerFn({ method: "POST" }).handler(
  async () => {
    try {
      // Use the admin client so the public catalog renders regardless of
      // RLS/GRANT state on the sports table (it's non-sensitive reference data).
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("sports")
        .select("id,name,slug")
        .order("name", { ascending: true });
      if (error) {
        console.error("getSportsCatalog query error:", error);
        return { sports: [] as SportLite[] };
      }
      return { sports: (data ?? []) as SportLite[] };
    } catch (error) {
      console.error("getSportsCatalog failed:", error);
      return { sports: [] as SportLite[] };
    }
  },
);

export const getMySportPrefs = createServerFn({ method: "POST" }).handler(
  async () => {
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const { createClient } = await import("@supabase/supabase-js");
      const req = getRequest();
      const authHeader = req?.headers?.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length)
        : "";
      const supabase = createClient(
        process.env.SUPABASE_URL!,
        process.env.SUPABASE_PUBLISHABLE_KEY!,
        token
          ? { global: { headers: { Authorization: `Bearer ${token}` } } }
          : undefined,
      );
      let userId: string | null = null;
      if (token) {
        const { data } = await supabase.auth.getClaims(token);
        userId = (data?.claims?.sub as string | undefined) ?? null;
      }
      if (!userId) {
        const { data: sportsRes } = await supabase
          .from("sports")
          .select("id,name,slug")
          .order("name", { ascending: true });
        return {
          prefs: null as MyPrefs,
          sports: (sportsRes ?? []) as SportLite[],
        };
      }
      const [prefsRes, sportsRes] = await Promise.all([
        supabase
          .from("user_sport_prefs")
          .select(
            "favorite_sport_ids,skill_level,preferred_distance_km,preferred_time_bands,barakah_mode",
          )
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.from("sports").select("id,name,slug").order("name", { ascending: true }),
      ]);
      return {
        prefs: (prefsRes.data ?? null) as MyPrefs,
        sports: (sportsRes.data ?? []) as SportLite[],
      };
    } catch (error) {
      console.error("getMySportPrefs failed:", error);
      return { prefs: null as MyPrefs, sports: [] as SportLite[] };
    }
  },
);

function sanitize(input: unknown) {
  const x = (input ?? {}) as Record<string, unknown>;
  const fav = Array.isArray(x.favorite_sport_ids)
    ? (x.favorite_sport_ids as unknown[])
        .filter((v): v is string => typeof v === "string")
        .slice(0, 12)
    : [];
  const skill = typeof x.skill_level === "string" ? x.skill_level : "any";
  const skillSafe = (SKILL_LEVELS as readonly string[]).includes(skill) ? skill : "any";
  const distRaw = typeof x.preferred_distance_km === "number" ? x.preferred_distance_km : 10;
  const distance = Math.max(1, Math.min(100, Math.round(distRaw)));
  const bands = Array.isArray(x.preferred_time_bands)
    ? (x.preferred_time_bands as unknown[])
        .filter((v): v is string => typeof v === "string")
        .filter((v) => (TIME_BANDS as string[]).includes(v))
    : [];
  const bandsSafe = bands.length ? bands : ["evening"];
  const barakah = !!x.barakah_mode;
  const energyRaw = typeof x.session_energy === "string" ? x.session_energy : "balanced";
  const energy = ["casual", "balanced", "competitive"].includes(energyRaw) ? energyRaw : "balanced";
  const posRaw = typeof x.preferred_position === "string" ? x.preferred_position : null;
  const position = posRaw && /^[A-Za-z]{1,8}$/.test(posRaw) ? posRaw : null;
  return {
    favorite_sport_ids: fav,
    skill_level: skillSafe,
    preferred_distance_km: distance,
    preferred_time_bands: bandsSafe,
    barakah_mode: barakah,
    session_energy: energy,
    preferred_position: position,
  };
}

export const upsertMySportPrefs = createServerFn({ method: "POST" })
  .inputValidator(sanitize)
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("user_sport_prefs")
      .upsert(
        { user_id: userId, ...data, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true, prefs: data };
  });

export const resetMySportPrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("user_sport_prefs")
      .delete()
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
