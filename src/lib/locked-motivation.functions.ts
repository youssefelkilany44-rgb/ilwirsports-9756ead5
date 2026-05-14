import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { estimateEta } from "@/lib/eta-math";

const FALLBACKS: Record<string, string[]> = {
  store: [
    "Keep grinding — the next discount tier is closer than you think.",
    "Every session sharpens your XP. Drops unlock for those who earn them.",
    "Your discipline is building the wardrobe of your future legacy.",
  ],
  clubs: [
    "Brotherhoods are forming. Your squad is closer than you think.",
    "Loyalty compounds. Stay ready — the clubs awaken soon.",
    "Iron sharpens iron. Keep showing up.",
  ],
  tournaments: [
    "The arena is being built around you. Train like the cup is tomorrow.",
    "Champions don't wait for the whistle — they prepare for it.",
    "Your bracket is being drawn. Earn your seed.",
  ],
  chats: [
    "Conversations of legends are loading.",
    "Brotherhood lines reopen soon — keep your voice ready.",
  ],
  home: ["The pitch is being polished. Your home of brothers returns soon."],
  sessions: ["Sessions return stronger. Stay warm, stay ready."],
  default: ["Stay ready. The ecosystem is leveling up around you."],
};

const REWARDS = [
  { level: 3, percent: 5, label: "Rising Discount" },
  { level: 6, percent: 10, label: "ILWIR+ Welcome" },
  { level: 12, percent: 15, label: "Vanguard Drop" },
  { level: 20, percent: 20, label: "Champion Tier" },
  { level: 30, percent: 25, label: "Legend Status" },
];

function levelFromXp(xp: number) {
  let level = 1, need = 200, acc = 0;
  while (acc + need <= xp) { acc += need; level += 1; need = Math.round(need * 1.25); }
  return { level, xpIntoLevel: xp - acc, xpForNext: need };
}

function pickFallback(feature: string): string {
  const list = FALLBACKS[feature] ?? FALLBACKS.default;
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Estimate how many days until the user reaches the next reward tier given
 * their recent XP velocity. Returns the central estimate plus a confidence
 * range derived from per-day variability (stddev).
 */
function estimateEta(
  recentXp: number,
  recentDays: number,
  xpGap: number,
  dailyTotals: number[],
): { etaDays: number | null; lowDays: number | null; highDays: number | null; perDay: number; stddev: number } {
  if (xpGap <= 0) return { etaDays: 0, lowDays: 0, highDays: 0, perDay: 0, stddev: 0 };
  if (recentXp <= 0 || recentDays <= 0) return { etaDays: null, lowDays: null, highDays: null, perDay: 0, stddev: 0 };
  const perDay = recentXp / recentDays;
  if (perDay <= 0) return { etaDays: null, lowDays: null, highDays: null, perDay: 0, stddev: 0 };

  const mean = dailyTotals.length ? dailyTotals.reduce((a, b) => a + b, 0) / dailyTotals.length : perDay;
  const variance = dailyTotals.length
    ? dailyTotals.reduce((a, b) => a + (b - mean) ** 2, 0) / dailyTotals.length
    : 0;
  const stddev = Math.sqrt(variance);

  const central = Math.min(365, Math.ceil(xpGap / perDay));
  const fast = Math.max(0.0001, perDay + stddev);
  const slow = Math.max(0.0001, perDay - stddev);
  const lowDays = Math.max(0, Math.floor(xpGap / fast));
  const highDays = Math.min(365, Math.ceil(xpGap / slow));
  return { etaDays: central, lowDays, highDays, perDay, stddev };
}

export const generateLockedMotivation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        feature: z.string().min(1).max(40),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const apiKey = process.env.LOVABLE_API_KEY;

    const since = Date.now() - 14 * 86400_000;
    const { data: xpRows } = await supabase
      .from("xp_events")
      .select("amount,created_at")
      .eq("user_id", userId);

    const rows: Array<{ amount: number; created_at: string }> = xpRows ?? [];
    const xp = rows.reduce((a, r) => a + (r.amount ?? 0), 0);
    let recentXp = 0;
    const dailyMap = new Map<string, number>();
    for (const r of rows) {
      const t = new Date(r.created_at).getTime();
      if (t >= since) {
        const amt = r.amount ?? 0;
        recentXp += amt;
        const day = new Date(r.created_at).toISOString().slice(0, 10);
        dailyMap.set(day, (dailyMap.get(day) ?? 0) + amt);
      }
    }
    // Fill zero-XP days across the 14-day window for honest variability.
    const dailyTotals: number[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      dailyTotals.push(dailyMap.get(d) ?? 0);
    }

    const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
    const next = REWARDS.find((r) => r.level > level) ?? null;

    let xpToNextReward = 0;
    if (next) {
      let l = level, into = xpIntoLevel, need = xpForNext;
      xpToNextReward += Math.max(0, need - into);
      while (l + 1 < next.level) {
        l += 1;
        need = Math.round(need * 1.25);
        xpToNextReward += need;
      }
    }
    const recentDays = dailyMap.size || 1;
    const { etaDays, lowDays, highDays, perDay, stddev } = next
      ? estimateEta(recentXp, recentDays, xpToNextReward, dailyTotals)
      : { etaDays: 0, lowDays: 0, highDays: 0, perDay: 0, stddev: 0 };

    // ── Persist a daily prediction snapshot for accuracy tracking ──────────
    // Also resolve any earlier predictions whose reward tier is now reached.
    try {
      // Resolve unlocked predictions
      const { data: unresolved } = await supabase
        .from("eta_predictions")
        .select("id, reward_level, predicted_unlock_date")
        .eq("user_id", userId)
        .is("actual_unlock_date", null);
      const today = new Date().toISOString().slice(0, 10);
      for (const p of unresolved ?? []) {
        if (level >= p.reward_level) {
          const predicted = new Date(p.predicted_unlock_date as string);
          const actual = new Date(today);
          const accuracy = Math.round((actual.getTime() - predicted.getTime()) / 86400_000);
          await supabase
            .from("eta_predictions")
            .update({
              actual_unlock_date: today,
              accuracy_days: accuracy,
              resolved_at: new Date().toISOString(),
            })
            .eq("id", p.id);
        }
      }

      // Insert at most one prediction per (user, reward_level) per day
      if (next && etaDays != null) {
        const { data: existing } = await supabase
          .from("eta_predictions")
          .select("id")
          .eq("user_id", userId)
          .eq("reward_level", next.level)
          .gte("created_at", `${today}T00:00:00Z`)
          .limit(1);
        if (!existing?.length) {
          const predictedUnlock = new Date(Date.now() + etaDays * 86400_000)
            .toISOString().slice(0, 10);
          await supabase.from("eta_predictions").insert({
            user_id: userId,
            reward_level: next.level,
            predicted_eta_days: etaDays,
            predicted_low_days: lowDays,
            predicted_high_days: highDays,
            predicted_unlock_date: predictedUnlock,
            current_level: level,
            current_xp: xp,
            recent_xp: recentXp,
            recent_days: recentDays,
            per_day_xp: Number(perDay.toFixed(3)),
            velocity_stddev: Number(stddev.toFixed(3)),
          });
        }
      }
    } catch {
      // Non-fatal — accuracy tracking should never block motivation.
    }

    const breakdown = {
      recentXp,
      recentDays,
      perDay: Number(perDay.toFixed(2)),
      stddev: Number(stddev.toFixed(2)),
      xpToNextReward,
      etaDays,
      lowDays,
      highDays,
    };

    if (!apiKey) {
      return {
        message: pickFallback(data.feature),
        source: "fallback" as const,
        level, xp, next, etaDays, lowDays, highDays, breakdown,
      };
    }

    const themePrompt: Record<string, string> = {
      store: "ILWIR Store is locked. Tease premium jerseys, exclusive drops, XP-unlocked rewards.",
      clubs: "Brotherhood Clubs are locked. Tease loyalty, squads forming, brotherhood rising.",
      tournaments: "Tournaments are locked. Tease the arena opening, bracket drawn, championship.",
      chats: "Chats are locked. Tease brotherhood lines reopening soon.",
      home: "Home is locked. Tease the home of brothers returning.",
      sessions: "Sessions are locked. Tease return to the pitch.",
    };
    const theme = themePrompt[data.feature] ?? "An ILWIR ecosystem feature is temporarily locked.";

    const ctx = [
      `User: Lv ${level}, ${xp} XP total, ${recentXp} XP in last 14 days.`,
      next
        ? `Next reward: Lv ${next.level} → ${next.percent}% off "${next.label}" (${xpToNextReward} XP away${etaDays != null ? `, ~${etaDays} days at current pace` : ""}).`
        : `User has unlocked all reward tiers.`,
    ].join(" ");

    try {
      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            {
              role: "system",
              content:
                "You are the ILWIR Sports motivational engine. Write ONE short cinematic line (max 18 words) for a premium Islamic sports super-app. Tone: elite, sporty, brotherhood, calm confidence. Reference the user's specific next unlock or ETA naturally when given. No emojis. No quotes. No hashtags. End with a period.",
            },
            { role: "user", content: `${theme} ${ctx} Write one motivational line.` },
          ],
        }),
      });
      if (!res.ok) {
        return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays, lowDays, highDays, breakdown };
      }
      const json: any = await res.json();
      const raw: string = json?.choices?.[0]?.message?.content ?? "";
      const cleaned = raw.replace(/["“”]/g, "").trim().split("\n")[0]?.slice(0, 200) || "";
      if (!cleaned) {
        return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays, lowDays, highDays, breakdown };
      }
      return { message: cleaned, source: "ai" as const, level, xp, next, etaDays, lowDays, highDays, breakdown };
    } catch {
      return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays, lowDays, highDays, breakdown };
    }
  });
