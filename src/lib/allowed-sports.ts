// Single source of truth for sports surfaced in selectors across the app.
export const ALLOWED_SPORTS = [
  "Badminton",
  "Basketball",
  "Cricket",
  "Cycling",
  "Football",
  "Futsal",
  "Gym/Fitness",
  "Hiking",
  "Netball",
  "Padel",
  "Pickleball",
  "Rugby",
  "Running",
  "Sepak Takraw",
  "Table Tennis",
  "Tennis",
  "Volleyball",
] as const;

// Visual + AI metadata per allowed sport.
export type SportMeta = {
  name: (typeof ALLOWED_SPORTS)[number];
  emoji: string;
  tone: "emerald" | "gold" | "sky" | "rose" | "violet" | "amber" | "cyan" | "lime";
  // AI suggestions
  recommendedCapacity: number;
  capacityRange: [number, number];
  defaultDurationMin: number;
  // Free-form venue category hints used to bias suggestions.
  venueHints: string[];
  titleSeeds: string[];
};

export const SPORT_META: Record<string, SportMeta> = {
  Football: {
    name: "Football",
    emoji: "⚽",
    tone: "emerald",
    recommendedCapacity: 14,
    capacityRange: [10, 22],
    defaultDurationMin: 90,
    venueHints: ["field", "stadium", "padang"],
    titleSeeds: ["Sunday Kickabout", "Floodlight 7s", "Brotherhood League"],
  },
  Futsal: {
    name: "Futsal",
    emoji: "🥅",
    tone: "emerald",
    recommendedCapacity: 10,
    capacityRange: [8, 14],
    defaultDurationMin: 90,
    venueHints: ["futsal", "court", "indoor"],
    titleSeeds: ["Friday Night Futsal", "Brotherhood Futsal", "Floodlight Futsal"],
  },
  Badminton: {
    name: "Badminton",
    emoji: "🏸",
    tone: "lime",
    recommendedCapacity: 8,
    capacityRange: [2, 16],
    defaultDurationMin: 90,
    venueHints: ["badminton", "hall", "court"],
    titleSeeds: ["Doubles Night", "Smash Hour", "Shuttle Sessions"],
  },
  Basketball: {
    name: "Basketball",
    emoji: "🏀",
    tone: "amber",
    recommendedCapacity: 10,
    capacityRange: [4, 14],
    defaultDurationMin: 90,
    venueHints: ["basketball", "court"],
    titleSeeds: ["Run It Back 5s", "Court Kings", "Pickup Hoops"],
  },
  Volleyball: {
    name: "Volleyball",
    emoji: "🏐",
    tone: "gold",
    recommendedCapacity: 12,
    capacityRange: [8, 18],
    defaultDurationMin: 90,
    venueHints: ["volleyball", "beach", "court"],
    titleSeeds: ["Spike Night", "Beach Bumps"],
  },
  Netball: {
    name: "Netball",
    emoji: "🥎",
    tone: "rose",
    recommendedCapacity: 14,
    capacityRange: [10, 18],
    defaultDurationMin: 75,
    venueHints: ["netball", "court"],
    titleSeeds: ["Netball Run", "Center Pass"],
  },
  Pickleball: {
    name: "Pickleball",
    emoji: "🎾",
    tone: "lime",
    recommendedCapacity: 8,
    capacityRange: [2, 12],
    defaultDurationMin: 75,
    venueHints: ["pickleball", "court"],
    titleSeeds: ["Pickle Doubles", "Dink Night"],
  },
  Padel: {
    name: "Padel",
    emoji: "🎾",
    tone: "cyan",
    recommendedCapacity: 4,
    capacityRange: [2, 8],
    defaultDurationMin: 90,
    venueHints: ["padel", "club"],
    titleSeeds: ["Padel Doubles", "Glass Court Night"],
  },
  Tennis: {
    name: "Tennis",
    emoji: "🎾",
    tone: "lime",
    recommendedCapacity: 4,
    capacityRange: [2, 8],
    defaultDurationMin: 90,
    venueHints: ["tennis", "club", "court"],
    titleSeeds: ["Doubles Set", "Baseline Battle"],
  },
  Running: {
    name: "Running",
    emoji: "🏃",
    tone: "emerald",
    recommendedCapacity: 20,
    capacityRange: [2, 80],
    defaultDurationMin: 60,
    venueHints: ["park", "trail", "track"],
    titleSeeds: ["Sunrise 5K", "Trail Run", "Tempo Tuesdays"],
  },
  Cycling: {
    name: "Cycling",
    emoji: "🚴",
    tone: "sky",
    recommendedCapacity: 12,
    capacityRange: [2, 60],
    defaultDurationMin: 120,
    venueHints: ["park", "loop", "trail"],
    titleSeeds: ["Sunrise Spin", "Hill Repeats", "Long Loop"],
  },
  "Table Tennis": {
    name: "Table Tennis",
    emoji: "🏓",
    tone: "rose",
    recommendedCapacity: 6,
    capacityRange: [2, 12],
    defaultDurationMin: 60,
    venueHints: ["table tennis", "ping pong", "club"],
    titleSeeds: ["Paddle Night", "Ping Round-Robin"],
  },
  "Gym/Fitness": {
    name: "Gym/Fitness",
    emoji: "💪",
    tone: "amber",
    recommendedCapacity: 8,
    capacityRange: [2, 30],
    defaultDurationMin: 60,
    venueHints: ["gym", "studio"],
    titleSeeds: ["Pump Class", "HIIT Circuit"],
  },
  Hiking: {
    name: "Hiking",
    emoji: "🥾",
    tone: "emerald",
    recommendedCapacity: 12,
    capacityRange: [2, 40],
    defaultDurationMin: 240,
    venueHints: ["trail", "mountain", "park"],
    titleSeeds: ["Sunrise Hike", "Weekend Trail"],
  },
  "Sepak Takraw": {
    name: "Sepak Takraw",
    emoji: "🤾",
    tone: "gold",
    recommendedCapacity: 6,
    capacityRange: [4, 12],
    defaultDurationMin: 75,
    venueHints: ["takraw", "court", "padang"],
    titleSeeds: ["Takraw Night", "Chinlone Run"],
  },
  Cricket: {
    name: "Cricket",
    emoji: "🏏",
    tone: "emerald",
    recommendedCapacity: 14,
    capacityRange: [6, 22],
    defaultDurationMin: 180,
    venueHints: ["cricket", "field", "oval"],
    titleSeeds: ["T20 Pickup", "Saturday Cricket"],
  },
  Rugby: {
    name: "Rugby",
    emoji: "🏉",
    tone: "rose",
    recommendedCapacity: 14,
    capacityRange: [10, 30],
    defaultDurationMin: 90,
    venueHints: ["rugby", "field", "pitch"],
    titleSeeds: ["Touch Rugby", "Sevens Run"],
  },
};

export function getSportMeta(name?: string | null): SportMeta | null {
  if (!name) return null;
  return SPORT_META[name] ?? null;
}

/**
 * Localised display name for a catalog sport. Catalog data stays English in the
 * database; only the label shown to the user is translated. Unknown sports fall
 * back to the raw name. Pass the `t` from `useI18n()`.
 */
export function sportDisplayName(
  t: (key: string) => string,
  name?: string | null,
): string {
  if (!name) return "";
  if (!(ALLOWED_SPORTS as readonly string[]).includes(name)) return name;
  const key = `sport.${name}`;
  const out = t(key);
  return out && out !== key ? out : name;
}
