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
 * Windows: '24h' | '3h' | '90m' | '60m' | '45m' | 'live'
 */

export type ReminderWindow = "24h" | "3h" | "90m" | "60m" | "45m" | "live";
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

const SOCIAL = new Set(["padel", "pickleball", "tennis", "badminton", "table-tennis", "squash"]);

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

/**
 * Punctuality / Ikhlās / Respect rotation — sport-tone agnostic, brand-warm,
 * never shaming. Threaded into the T-90m/T-60m/T-45m reminder bodies so
 * confirming early stops being a "set-and-flake" loophole.
 */
export const PUNCTUALITY_LINES: ReadonlyArray<string> = [
  "Your word is an amānah — Ikhlās means you keep it.",
  "Respect the squad's time. Be there when you said.",
  "On time is on-brand. No ego, just ILWIR.",
  "Leaving five minutes early is barakah for the whole team.",
  "Show up for the brothers who showed up for you.",
  "Punctuality is sunnah. Bring it to the pitch.",
];

export function pickPunctualityLine(seed: number): string {
  const n = PUNCTUALITY_LINES.length;
  const i = (((seed | 0) % n) + n) % n;
  return PUNCTUALITY_LINES[i]!;
}

/**
 * Prayer-aware reminder snippet. When a fard prayer (esp. Maghrib/Isha)
 * falls before kickoff at the venue, inject this calm line.
 */
export function prayerReminderLine(
  prayerLabel: string,
  time: string,
  venueName: string | null,
): string {
  const where = venueName ? `at ${venueName}` : "at the venue";
  return `🤲 ${prayerLabel} ${where} is ${time} tonight — pray first, then come play. The game waits; the prayer doesn't.`;
}

/** Title is short — body adds context. Replace {title} with session.title. */
export function reminderCopy(tone: SportTone, window: ReminderWindow, sessionTitle: string): Copy {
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

  if (window === "60m") {
    // The re-confirm — final touch for confirmed players.
    switch (tone) {
      case "competitive":
        return {
          title: `⚽ Kickoff in 1 hour · ${t}`,
          body: "Leaving soon? Tap ✅ I'm on my way.",
        };
      case "social":
        return {
          title: `🎾 1 hour to go · ${t}`,
          body: "Heading over? Tap ✅ I'm on my way so the squad knows.",
        };
      case "calm":
        return {
          title: `🌿 1 hour out · ${t}`,
          body: "Almost time. Tap ✅ I'm on my way when you set off.",
        };
      case "deen":
        return {
          title: `🌙 1 hour · ${t}`,
          body: "Tap ✅ I'm on my way so the gathering can settle.",
        };
    }
  }

  if (window === "90m") {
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
        return {
          title: `🏟 3 hours · ${t}`,
          body: "Final prep. Confirm your kit, your crew, your fire.",
        };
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

/**
 * The promoted-player prompt (022 T296 = 007 T039).
 *
 * A waitlisted player promoted after the T-24h ask never answered it, so the
 * ordinary T-60 re-confirm (which targets already-confirmed players) skips
 * them. This is their single T-60 ask: confirm the seat, and give an ETA if
 * they are running late. Deliberately transactional — it is not decorated with
 * the prayer/punctuality rotation, so the ask stays one tap.
 */
export function promotedWaitlistCopy(tone: SportTone, sessionTitle: string): Copy {
  const t = sessionTitle.trim();
  switch (tone) {
    case "competitive":
      return {
        title: `You're in · ${t}`,
        body: "A seat opened up. 1 hour to go — tap to confirm you're coming, or tell us your ETA if you're running late.",
      };
    case "social":
      return {
        title: `You're in · ${t}`,
        body: "A place opened up. 1 hour to go — tap to confirm, or tell us your ETA if you're running late.",
      };
    case "calm":
      return {
        title: `You're in · ${t}`,
        body: "A place opened up for you. 1 hour to go — confirm when you can, or share your ETA if you're running late.",
      };
    case "deen":
      return {
        title: `You're in · ${t}`,
        body: "A place opened up. 1 hour to go — please confirm, or share your ETA if you'll be delayed.",
      };
  }
}
