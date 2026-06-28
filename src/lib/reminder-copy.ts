/**
 * Sport-tone reminder copy.
 *
 * Maps a sport slug + reminder window to a short, ILWIR-voiced push title/body.
 * Tones:
 *   - competitive: team-vs-team, intensity language (football, futsal, basketball, rugby, etc.)
 *   - social: rallies / doubles / friendly (padel, pickleball, tennis, badminton, table-tennis, squash)
 *   - calm: individual endurance / wellness (running, hiking, cycling, gym-fitness, archery, equestrian, golf)
 *   - deen: prayer / quiet (silent_prayer-style sessions; reserved)
 *
 * Windows: '24h' | '3h' | '45m' | 'live'
 */

export type ReminderWindow = "24h" | "3h" | "90m" | "45m" | "live";
export type SportTone = "competitive" | "social" | "calm" | "deen";

const COMPETITIVE = new Set([
  "football",
  "futsal",
  "basketball",
  "rugby",
  "cricket",
  "volleyball",
  "netball",
  "handball",
  "hockey",
  "field-hockey",
]);

const SOCIAL = new Set([
  "padel",
  "pickleball",
  "tennis",
  "badminton",
  "table-tennis",
  "squash",
]);

const CALM = new Set([
  "running",
  "hiking",
  "cycling",
  "gym-fitness",
  "archery",
  "equestrian",
  "golf",
  "swimming",
  "yoga",
]);

export function toneForSport(slug: string | null | undefined): SportTone {
  if (!slug) return "social";
  const s = slug.toLowerCase();
  if (COMPETITIVE.has(s)) return "competitive";
  if (SOCIAL.has(s)) return "social";
  if (CALM.has(s)) return "calm";
  return "social";
}

type Copy = { title: string; body: string };

/** Title is short — body adds context. Replace {title} with session.title. */
export function reminderCopy(
  tone: SportTone,
  window: ReminderWindow,
  sessionTitle: string,
): Copy {
  const t = sessionTitle.trim();

  if (window === "live") {
    switch (tone) {
      case "competitive":
        return { title: `🔥 Kickoff · ${t}`, body: "Whistle's about to go. Show up. Show out." };
      case "social":
        return { title: `🎾 First serve · ${t}`, body: "Court's ready. Your squad's warming up." };
      case "calm":
        return { title: `🌅 Starting now · ${t}`, body: "One breath. Begin." };
      case "deen":
        return { title: `🕌 Beginning · ${t}`, body: "Quiet steps. Open heart." };
    }
  }

  if (window === "45m") {
    switch (tone) {
      case "competitive":
        return { title: `⚡ 45 min · ${t}`, body: "Lace up. Hydrate. Eyes on the game." };
      case "social":
        return { title: `🎾 45 min · ${t}`, body: "Grab the racket — court's almost yours." };
      case "calm":
        return { title: `🌿 45 min · ${t}`, body: "Slow start. Easy pace. You've got this." };
      case "deen":
        return { title: `🌙 45 min · ${t}`, body: "Prepare in silence." };
    }
  }

  if (window === "90m") {
    // Personal-feeling nudge, only sent to still-pending players.
    switch (tone) {
      case "competitive":
        return { title: `Holding your spot · ${t}`, body: "90 minutes out. Quick tap — you in?" };
      case "social":
        return { title: `Holding your spot · ${t}`, body: "Court's almost ready. You coming?" };
      case "calm":
        return { title: `Holding your spot · ${t}`, body: "We're starting soon. Quick yes/no?" };
      case "deen":
        return { title: `Holding your spot · ${t}`, body: "Almost time. Will you join us?" };
    }
  }

  if (window === "3h") {
    switch (tone) {
      case "competitive":
        return { title: `🏟 3 hours · ${t}`, body: "Final prep. Confirm your kit, your crew, your fire." };
      case "social":
        return { title: `🤝 3 hours · ${t}`, body: "Rally check — see you on court." };
      case "calm":
        return { title: `🍃 3 hours · ${t}`, body: "Eat light. Breathe deep. Move soon." };
      case "deen":
        return { title: `🤲 3 hours · ${t}`, body: "A moment of stillness before we gather." };
    }
  }

  // 24h
  switch (tone) {
    case "competitive":
      return { title: `📅 Tomorrow · ${t}`, body: "Lock it in. Bring the team energy." };
    case "social":
      return { title: `📅 Tomorrow · ${t}`, body: "Rally locked in for tomorrow. See you there." };
    case "calm":
      return { title: `📅 Tomorrow · ${t}`, body: "Plan your route. Rest tonight." };
    case "deen":
      return { title: `📅 Tomorrow · ${t}`, body: "We gather tomorrow, inshaAllah." };
  }
}
