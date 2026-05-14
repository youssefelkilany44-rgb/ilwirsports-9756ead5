import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const FALLBACKS: Record<string, string[]> = {
  store: [
    "Keep grinding — exclusive jerseys are waiting just past the next horizon.",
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
  home: [
    "The pitch is being polished. Your home of brothers returns soon.",
  ],
  sessions: [
    "Sessions return stronger. Stay warm, stay ready.",
  ],
  default: ["Stay ready. The ecosystem is leveling up around you."],
};

function pickFallback(feature: string): string {
  const list = FALLBACKS[feature] ?? FALLBACKS.default;
  return list[Math.floor(Math.random() * list.length)];
}

export const generateLockedMotivation = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        feature: z.string().min(1).max(40),
        xp: z.number().int().min(0).max(1_000_000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      return { message: pickFallback(data.feature), source: "fallback" as const };
    }

    const xpLine =
      typeof data.xp === "number"
        ? `The user currently has ${data.xp} XP earned through sessions, attendance, Barakah streaks, and community activity.`
        : "The user is actively earning XP through sessions and community.";

    const themePrompt: Record<string, string> = {
      store: "ILWIR Store is locked. Tease premium jerseys, exclusive drops, XP-unlocked rewards.",
      clubs: "Brotherhood Clubs are locked. Tease loyalty, squads forming, brotherhood rising.",
      tournaments: "Tournaments are locked. Tease the arena opening, bracket drawn, championship.",
      chats: "Chats are locked. Tease brotherhood lines reopening soon.",
      home: "Home is locked. Tease the home of brothers returning.",
      sessions: "Sessions are locked. Tease return to the pitch.",
    };

    const theme = themePrompt[data.feature] ?? "An ILWIR ecosystem feature is temporarily locked.";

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
                "You are the ILWIR Sports motivational engine. Write ONE short cinematic line (max 14 words) for a premium Islamic sports super-app. Tone: elite, sporty, brotherhood, calm confidence. No emojis. No quotes. No hashtags. End with a period.",
            },
            {
              role: "user",
              content: `${theme} ${xpLine} Write one motivational line.`,
            },
          ],
        }),
      });
      if (!res.ok) {
        return { message: pickFallback(data.feature), source: "fallback" as const };
      }
      const json: any = await res.json();
      const raw: string = json?.choices?.[0]?.message?.content ?? "";
      const cleaned = raw.replace(/["“”]/g, "").trim().split("\n")[0]?.slice(0, 160) || "";
      if (!cleaned) return { message: pickFallback(data.feature), source: "fallback" as const };
      return { message: cleaned, source: "ai" as const };
    } catch {
      return { message: pickFallback(data.feature), source: "fallback" as const };
    }
  });
