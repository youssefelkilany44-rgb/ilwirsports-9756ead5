/**
 * UK SEO matrix — city × sport combinations for landing pages, OG
 * images, and sitemap generation. Kept in one place so the sitemap,
 * OG endpoint, and head builders stay in sync.
 */

export const UK_CITY_SLUGS = [
  "london",
  "manchester",
  "birmingham",
  "liverpool",
  "leeds",
  "glasgow",
  "edinburgh",
  "bristol",
  "nottingham",
  "sheffield",
  "cardiff",
  "newcastle",
  "southampton",
  "coventry",
  "leicester",
] as const;

export const UK_SPORT_SLUGS = [
  "futsal",
  "football",
  "badminton",
  "padel",
  "pickleball",
  "basketball",
  "tennis",
  "squash",
  "volleyball",
  "running",
  "cycling",
  "golf",
] as const;

export type UkCitySlug = (typeof UK_CITY_SLUGS)[number];
export type UkSportSlug = (typeof UK_SPORT_SLUGS)[number];

export function isUkCitySlug(slug: string): slug is UkCitySlug {
  return (UK_CITY_SLUGS as readonly string[]).includes(slug.toLowerCase());
}

export function ukSportCityCombos(): { sport: UkSportSlug; city: UkCitySlug }[] {
  const out: { sport: UkSportSlug; city: UkCitySlug }[] = [];
  for (const sport of UK_SPORT_SLUGS) {
    for (const city of UK_CITY_SLUGS) out.push({ sport, city });
  }
  return out;
}

/** Deterministic accent colour per sport — drives OG image gradients. */
export function ukSportAccent(sport: string): { from: string; to: string; emoji: string } {
  const m: Record<string, { from: string; to: string; emoji: string }> = {
    futsal:     { from: "#0EA5E9", to: "#1E293B", emoji: "⚽" },
    football:   { from: "#16A34A", to: "#052E16", emoji: "⚽" },
    badminton:  { from: "#F59E0B", to: "#451A03", emoji: "🏸" },
    padel:      { from: "#22D3EE", to: "#0E7490", emoji: "🎾" },
    pickleball: { from: "#84CC16", to: "#365314", emoji: "🥒" },
    basketball: { from: "#F97316", to: "#7C2D12", emoji: "🏀" },
    tennis:     { from: "#EAB308", to: "#3F3F46", emoji: "🎾" },
    squash:     { from: "#EF4444", to: "#450A0A", emoji: "🟦" },
    volleyball: { from: "#FB923C", to: "#1E3A8A", emoji: "🏐" },
    running:    { from: "#A855F7", to: "#1E1B4B", emoji: "🏃" },
    cycling:    { from: "#06B6D4", to: "#083344", emoji: "🚴" },
    golf:       { from: "#10B981", to: "#064E3B", emoji: "⛳" },
  };
  return m[sport.toLowerCase()] ?? { from: "#D4AF37", to: "#1A1A1A", emoji: "🏆" };
}
