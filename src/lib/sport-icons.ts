// Sport-aware emoji glyph for map pins, venue rows, and chips.
// Keep purely lookup — no React, no DOM, safe in server fns too.

const ICONS: Record<string, string> = {
  football: "⚽",
  soccer: "⚽",
  futsal: "⚽",
  basketball: "🏀",
  badminton: "🏸",
  tennis: "🎾",
  "table-tennis": "🏓",
  "table-tennis-ping-pong": "🏓",
  volleyball: "🏐",
  cricket: "🏏",
  baseball: "⚾",
  rugby: "🏉",
  hockey: "🏒",
  golf: "⛳",
  cycling: "🚴",
  running: "🏃",
  trail: "🥾",
  hiking: "🥾",
  swimming: "🏊",
  martial: "🥋",
  bjj: "🥋",
  boxing: "🥊",
  archery: "🏹",
  bowling: "🎳",
  skating: "🛼",
  climbing: "🧗",
  pickleball: "🏓",
  padel: "🎾",
  squash: "🎾",
  esports: "🎮",
  fitness: "🏋️",
  gym: "🏋️",
  yoga: "🧘",
};

const DEFAULT = "📍";

export function sportIcon(sportSlug: string | null | undefined): string {
  if (!sportSlug) return DEFAULT;
  const s = sportSlug.toLowerCase();
  if (ICONS[s]) return ICONS[s];
  // Fuzzy match on first matching token
  for (const key of Object.keys(ICONS)) {
    if (s.includes(key)) return ICONS[key];
  }
  return DEFAULT;
}

export function sportIconForVenue(sportSlugs: string[] | null | undefined): string {
  if (!sportSlugs || sportSlugs.length === 0) return DEFAULT;
  return sportIcon(sportSlugs[0]);
}
