import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const REWARDS = [
  { level: 3,  code: "ILWIR5",  percent: 5,  label: "Rising Discount" },
  { level: 6,  code: "ILWIR10", percent: 10, label: "ILWIR+ Welcome" },
  { level: 12, code: "VANG15",  percent: 15, label: "Vanguard Drop" },
  { level: 20, code: "CHAMP20", percent: 20, label: "Champion Tier" },
  { level: 30, code: "LGND25",  percent: 25, label: "Legend Status" },
] as const;

function levelFromXp(xp: number) {
  let level = 1, need = 200, acc = 0;
  while (acc + need <= xp) { acc += need; level += 1; need = Math.round(need * 1.25); }
  return { level, xpIntoLevel: xp - acc, xpForNext: need };
}

function tierFromLevel(level: number) {
  if (level >= 30) return { name: "Legend", grad: "from-amber-400 via-yellow-300 to-amber-500" };
  if (level >= 20) return { name: "Champion", grad: "from-emerald-300 via-teal-200 to-emerald-400" };
  if (level >= 12) return { name: "Vanguard", grad: "from-emerald-400 to-cyan-300" };
  if (level >= 6)  return { name: "Rising", grad: "from-emerald-500 to-emerald-300" };
  return { name: "Rookie", grad: "from-zinc-400 to-zinc-200" };
}

async function fetchIdentityCore(supabase: any, userId: string) {
  const sinceIso = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

  const [
    profileRes, sessionsAttendedRes, sessionsHostedRes, mvpRes,
    prayerRes, clubsRes, rankingRes, xpSumRes, xpFeedRes,
  ] = await Promise.all([
    supabase.from("profiles").select("id,display_name,username,avatar_url,bio,location,jersey_size").eq("id", userId).maybeSingle(),
    supabase.from("session_participants").select("id", { count: "exact", head: true }).eq("user_id", userId).in("status", ["joined","attended"]),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("host_id", userId),
    supabase.from("tournament_matches").select("id", { count: "exact", head: true }).eq("mvp_user_id", userId),
    supabase.from("prayer_logs").select("prayer_date").eq("user_id", userId).gte("prayer_date", sinceIso.slice(0,10)),
    supabase.from("club_members").select("club_id,role,clubs(name,logo_url,slug)").eq("user_id", userId).limit(6),
    supabase.from("club_rankings").select("points,wins,losses,mvp_count").eq("user_id", userId),
    supabase.from("xp_events").select("amount").eq("user_id", userId),
    supabase.from("xp_events").select("id,amount,reason,ref_type,ref_id,metadata,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
  ]);

  const dates = new Set((prayerRes.data ?? []).map((r: any) => r.prayer_date));
  let streak = 0; const cur = new Date();
  if (!dates.has(cur.toISOString().slice(0,10))) cur.setDate(cur.getDate() - 1);
  while (dates.has(cur.toISOString().slice(0,10))) { streak += 1; cur.setDate(cur.getDate() - 1); }

  const xp = (xpSumRes.data ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
  const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
  const tier = tierFromLevel(level);

  const sessionsCount = sessionsAttendedRes.count ?? 0;
  const hostedCount = sessionsHostedRes.count ?? 0;
  const mvpCount = mvpRes.count ?? 0;
  const totalPoints = (rankingRes.data ?? []).reduce((a: number, r: any) => a + (r.points ?? 0), 0);
  const wins = (rankingRes.data ?? []).reduce((a: number, r: any) => a + (r.wins ?? 0), 0);

  return {
    profile: profileRes.data ?? null,
    identity: { level, xp, xpIntoLevel, xpForNext, tier, consistency: Math.round((dates.size / 30) * 100) },
    stats: { sessions: sessionsCount, hosted: hostedCount, mvps: mvpCount, wins, streak, prayerDays30: dates.size, clubPoints: totalPoints },
    clubs: clubsRes.data ?? [],
    achievements: [
      { key: "first-session", label: "First Whistle", tone: "emerald" as const, unlocked: sessionsCount >= 1 },
      { key: "ten-sessions", label: "Iron Boots", tone: "emerald" as const, unlocked: sessionsCount >= 10 },
      { key: "host", label: "Captain", tone: "gold" as const, unlocked: hostedCount >= 1 },
      { key: "host-five", label: "Commander", tone: "gold" as const, unlocked: hostedCount >= 5 },
      { key: "mvp", label: "MVP", tone: "gold" as const, unlocked: mvpCount >= 1 },
      { key: "streak-7", label: "7-Day Salah", tone: "emerald" as const, unlocked: streak >= 7 },
      { key: "streak-30", label: "30-Day Salah", tone: "gold" as const, unlocked: streak >= 30 },
    ],
    xpFeed: xpFeedRes.data ?? [],
  };
}

export const getIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    return fetchIdentityCore(supabase, userId);
  });

export const getRewards = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: xpRows } = await supabase.from("xp_events").select("amount").eq("user_id", userId);
    const xp = (xpRows ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
    const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
    const rewards = REWARDS.map((r) => ({
      ...r,
      unlocked: level >= r.level,
      levelsAway: Math.max(0, r.level - level),
    }));
    const next = rewards.find((r) => !r.unlocked) ?? null;
    return { xp, level, xpIntoLevel, xpForNext, tier: tierFromLevel(level), rewards, next };
  });

export const getAiIdentityPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const core = await fetchIdentityCore(supabase, userId);

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      return { plan: null, error: "AI gateway not configured" };
    }

    const prompt = `You are ILWIR's identity coach for a Muslim athlete. Tone: brotherly, brief, premium, no clichés. No emojis except sparingly. Output strict JSON.

User snapshot:
- Tier: ${core.identity.tier.name} (Lv ${core.identity.level}, ${core.identity.xp} XP)
- Sessions joined: ${core.stats.sessions}, hosted: ${core.stats.hosted}, MVPs: ${core.stats.mvps}, wins: ${core.stats.wins}
- Prayer streak: ${core.stats.streak} days, prayer days this month: ${core.stats.prayerDays30}/30
- Consistency: ${core.identity.consistency}%
- Clubs: ${core.clubs.length}

Generate a one-week identity plan. Schema:
{
  "headline": string (max 8 words, sporty, motivational),
  "summary": string (max 30 words, second person),
  "sport": [ { "title": string, "detail": string } x3 ],
  "deen": [ { "title": string, "detail": string } x3 ],
  "challenge": { "title": string, "xp_target": number }
}`;

    try {
      const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: "You return ONLY valid JSON, no prose, no code fences." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!r.ok) {
        if (r.status === 429) return { plan: null, error: "AI is busy, try again in a moment." };
        if (r.status === 402) return { plan: null, error: "AI credits exhausted." };
        return { plan: null, error: `AI error ${r.status}` };
      }
      const j = await r.json();
      const content = j?.choices?.[0]?.message?.content ?? "";
      const cleaned = content.replace(/^```json\s*|\s*```$/g, "").trim();
      const plan = JSON.parse(cleaned);
      return { plan, error: null };
    } catch (e) {
      console.error("AI plan failed", e);
      return { plan: null, error: "Could not generate plan." };
    }
  });
