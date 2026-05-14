import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
 * their recent XP velocity. Returns null when there's not enough signal.
 */
function estimateEtaDays(recentXp: number, recentDays: number, xpGap: number): number | null {
  if (xpGap <= 0) return 0;
  if (recentXp <= 0 || recentDays <= 0) return null;
  const perDay = recentXp / recentDays;
  if (perDay <= 0) return null;
  const days = Math.ceil(xpGap / perDay);
  return Math.min(days, 365);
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

    // Pull XP context server-side so every locked feature gets a personalised,
    // ETA-aware AI line — not a generic blurb.
    const since = Date.now() - 14 * 86400_000;
    const { data: xpRows } = await supabase
      .from("xp_events")
      .select("amount,created_at")
      .eq("user_id", userId);

    const rows: Array<{ amount: number; created_at: string }> = xpRows ?? [];
    const xp = rows.reduce((a, r) => a + (r.amount ?? 0), 0);
    let recentXp = 0;
    const recentDates = new Set<string>();
    for (const r of rows) {
      const t = new Date(r.created_at).getTime();
      if (t >= since) {
        recentXp += r.amount ?? 0;
        recentDates.add(new Date(r.created_at).toISOString().slice(0, 10));
      }
    }
    const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
    const next = REWARDS.find((r) => r.level > level) ?? null;

    // Sum of XP needed to climb from current level to the next reward level.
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
    const etaDays = next ? estimateEtaDays(recentXp, recentDates.size || 1, xpToNextReward) : 0;

    if (!apiKey) {
      return {
        message: pickFallback(data.feature),
        source: "fallback" as const,
        level, xp, next, etaDays,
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
        return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays };
      }
      const json: any = await res.json();
      const raw: string = json?.choices?.[0]?.message?.content ?? "";
      const cleaned = raw.replace(/["“”]/g, "").trim().split("\n")[0]?.slice(0, 200) || "";
      if (!cleaned) {
        return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays };
      }
      return { message: cleaned, source: "ai" as const, level, xp, next, etaDays };
    } catch {
      return { message: pickFallback(data.feature), source: "fallback" as const, level, xp, next, etaDays };
    }
  });
