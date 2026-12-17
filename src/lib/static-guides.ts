/**
 * Internal-linking map for the hand-written /blog/* guides.
 *
 * These pages are static routes, so the DB-backed related-article ladder never
 * reaches them. Keeping the map here lets sport hubs link to the guides for
 * their sport and lets every guide link to its siblings, so crawlers can reach
 * each guide from several crawlable HTML links instead of the sitemap alone.
 */
export type StaticGuide = {
  slug: string;
  title: string;
  /** Sport clusters this guide belongs to. "general" guides suit any hub. */
  sports: readonly string[];
  /** Places the guide covers, used to rank siblings. */
  places: readonly string[];
};

export const STATIC_GUIDES: readonly StaticGuide[] = [
  {
    slug: "where-to-play-social-football-futsal-kuala-lumpur",
    title: "Where to play futsal and football in Kuala Lumpur",
    sports: ["futsal"],
    places: ["kl"],
  },
  {
    slug: "subang-futsal-playbook",
    title: "Subang Jaya Futsal Playbook: Courts, Costs & Peak Hours (2026)",
    sports: ["futsal"],
    places: ["subang"],
  },
  {
    slug: "futsal-tactics-5-a-side-guide",
    title: "5-a-Side Futsal Tactics: Diamond vs Square Formations",
    sports: ["futsal"],
    places: [],
  },
  {
    slug: "padel-malaysia-2026-guide",
    title: "Padel Malaysia 2026 Guide: Clubs, Costs & How to Start",
    sports: ["padel"],
    places: ["my"],
  },
  {
    slug: "kl-padel-court-guide",
    title: "Where to Play Padel in Kuala Lumpur: 2026 Guide",
    sports: ["padel"],
    places: ["kl"],
  },
  {
    slug: "padel-subang-where-to-play",
    title: "Padel in Subang: Where to Play, Costs & How to Start (2026)",
    sports: ["padel"],
    places: ["subang"],
  },
  {
    slug: "badminton-petaling-jaya-courts",
    title: "Badminton Courts in PJ: How to Pick a Good Hall (2026)",
    sports: ["badminton"],
    places: ["pj"],
  },
  {
    slug: "pj-badminton-hall-reviews",
    title: "Petaling Jaya Badminton Halls: Airflow & Flooring Guide",
    sports: ["badminton"],
    places: ["pj"],
  },
  {
    slug: "sunway-pickleball-scene",
    title: "Pickleball in Bandar Sunway: Courts, Communities & Gear",
    sports: ["pickleball"],
    places: ["subang"],
  },
  {
    slug: "bangsar-running-routes",
    title: "The Best 5km & 10km Running Routes in Bangsar & Damansara",
    sports: ["running"],
    places: ["kl"],
  },
  {
    slug: "halal-sports-nutrition-malaysia",
    title: "Halal Sports Nutrition: Pre-Match Fuel & Recovery in Malaysia",
    sports: ["general"],
    places: ["my"],
  },
  {
    slug: "match-day-prayer-scheduling",
    title: "How to Balance Evening Matches with Maghrib & Isha Prayers",
    sports: ["general"],
    places: ["my"],
  },
  {
    slug: "how-to-host-your-first-sports-session",
    title: "How to Host Your First Sports Session (Without the Drama)",
    sports: ["general"],
    places: [],
  },
  {
    slug: "sports-community-malaysia",
    title: "How to Build a Sports Community in Malaysia (2026 Playbook)",
    sports: ["general"],
    places: ["my"],
  },
  {
    slug: "women-sports-malaysia",
    title: "Women's Sports in Malaysia: Where to Play in 2026",
    sports: ["general"],
    places: ["my"],
  },
  {
    slug: "sports-near-me-malaysia",
    title: "Sports Near Me: How to Find Games in Malaysia Tonight",
    sports: ["general"],
    places: ["my"],
  },
];

const sportKey = (sport: string) => sport.trim().toLowerCase();

/** Guides a sport hub should link to. Sports with no guide, or "Sports", get the general set. */
export function staticGuidesForSport(sport: string, limit = 4): { slug: string; title: string }[] {
  const key = sportKey(sport);
  const own = STATIC_GUIDES.filter((g) => g.sports.includes(key));
  const general = STATIC_GUIDES.filter((g) => g.sports.includes("general"));
  const picked = own.length > 0 ? own : general;
  return picked.slice(0, limit).map(({ slug, title }) => ({ slug, title }));
}

/** Sibling guides for one article: same sport first, then same place, then general. */
export function relatedStaticGuides(slug: string, limit = 3): { slug: string; title: string }[] {
  const current = STATIC_GUIDES.find((g) => g.slug === slug);
  if (!current) return [];
  const score = (g: StaticGuide) =>
    (g.sports.some((s) => s !== "general" && current.sports.includes(s)) ? 4 : 0) +
    (g.places.some((p) => current.places.includes(p)) ? 2 : 0) +
    (g.sports.includes("general") ? 1 : 0);
  return STATIC_GUIDES.filter((g) => g.slug !== slug)
    .map((g, i) => ({ g, i, s: score(g) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map(({ g }) => ({ slug: g.slug, title: g.title }));
}

