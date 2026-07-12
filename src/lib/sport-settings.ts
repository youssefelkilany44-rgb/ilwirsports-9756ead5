/**
 * Per-sport dynamic settings registry.
 *
 * Each sport defines an array of "groups" (Field → choices). The session
 * creation wizard renders the right group set based on the selected sport,
 * persists selections into the `sessions.sport_settings` jsonb column, and
 * the server sanitizes them against this same registry so callers can't
 * sneak in arbitrary keys/values.
 *
 * Football and Futsal intentionally keep their existing play_format / game
 * template / etc. as first-class form fields — the groups here are PURELY
 * ADDITIVE polish (surface, intensity, referee, recording, …). Nothing in
 * the Football/Futsal main flow changes.
 *
 * Plus: rotating Five Pillars encouragement and per-sport tagline seeds.
 */

import { ALLOWED_SPORTS } from "@/lib/allowed-sports";

export type SportSettingGroup = {
  /** stable key persisted in jsonb */
  id: string;
  label: string;
  hint?: string;
  /** "single" = one of options; "multi" = subset; "toggle" = on/off */
  kind: "single" | "multi" | "toggle";
  options?: { v: string; l: string }[];
};

export type SportSettingsSchema = {
  /** rotating ILWIR encouragement strings shown during creation */
  encouragement: string[];
  /** quick AI helper text under the panel header */
  aiHint: string;
  groups: SportSettingGroup[];
};

/* ─── Shared option presets ─────────────────────────────────────────── */
const INTENSITY = [
  { v: "casual", l: "Casual" },
  { v: "balanced", l: "Balanced" },
  { v: "competitive", l: "Competitive" },
];
const INDOOR_OUTDOOR = [
  { v: "indoor", l: "Indoor" },
  { v: "outdoor", l: "Outdoor" },
];
const SINGLES_DOUBLES = [
  { v: "singles", l: "Singles" },
  { v: "doubles", l: "Doubles" },
];

/* ─── Five Pillars rotating encouragements (shared base) ────────────── */
export const PILLAR_QUOTES = [
  "Lead with adab.",
  "Workrate beats hype.",
  "Play with respect.",
  "Compete with discipline.",
  "Brotherhood starts here.",
  "Every session starts with niyyah.",
  "Build chemistry. Build brotherhood.",
  "Lead with ikhlas. Dominate with discipline.",
];

/* ─── Per-sport schemas ─────────────────────────────────────────────── */
export const SPORT_SETTINGS: Record<string, SportSettingsSchema> = {
  Football: {
    aiHint: "Tuned for outdoor 11s and floodlit 7s — bibs, ref, GK on tap.",
    encouragement: [
      "Lead with ikhlas. Dominate with discipline.",
      "Build chemistry. Build brotherhood.",
      "Every session starts with niyyah.",
    ],
    groups: [
      {
        id: "pitch",
        label: "Pitch surface",
        kind: "single",
        options: [
          { v: "grass", l: "Grass" },
          { v: "turf", l: "Turf" },
          { v: "indoor", l: "Indoor" },
        ],
      },
      { id: "intensity", label: "Competitive intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Match extras",
        kind: "multi",
        options: [
          { v: "referee", l: "Referee" },
          { v: "bibs", l: "Bibs provided" },
          { v: "gk_required", l: "GK required" },
          { v: "recording", l: "Match recording" },
          { v: "tactical", l: "Tactical session" },
          { v: "mvp", l: "MVP enabled" },
          { v: "team_balance", l: "AI team balance" },
          { v: "skill_balance", l: "Skill balancing" },
          { v: "late_join", l: "Late join allowed" },
          { v: "rain_backup", l: "Rain backup" },
        ],
      },
    ],
  },

  Futsal: {
    aiHint: "Fast-paced indoor — fly-keeper, rotations, court tempo.",
    encouragement: [
      "Quick feet. Calm hearts.",
      "Rotate with respect, press with discipline.",
      "Every touch counts — every du'a too.",
    ],
    groups: [
      {
        id: "surface",
        label: "Court surface",
        kind: "single",
        options: [
          { v: "wood", l: "Wood" },
          { v: "rubber", l: "Rubber" },
          { v: "turf", l: "Turf" },
        ],
      },
      {
        id: "tempo",
        label: "Match tempo",
        kind: "single",
        options: [
          { v: "slow", l: "Slow" },
          { v: "medium", l: "Medium" },
          { v: "fast", l: "Fast" },
        ],
      },
      { id: "intensity", label: "Competitive intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Match extras",
        kind: "multi",
        options: [
          { v: "fly_keeper", l: "Fly keeper allowed" },
          { v: "rotation", l: "Team rotation system" },
          { v: "press", l: "Pressing style" },
          { v: "official_goals", l: "Official goals" },
          { v: "recording", l: "Court recording" },
          { v: "shoes_req", l: "Court shoes required" },
          { v: "team_balance", l: "AI team balance" },
          { v: "ladder", l: "Competitive ladder" },
        ],
      },
    ],
  },

  Badminton: {
    aiHint: "Precision over power. Rotation queues keep play smooth.",
    encouragement: [
      "Precision over power.",
      "Consistency builds greatness.",
      "Footwork is faith in motion.",
    ],
    groups: [
      { id: "format", label: "Format", kind: "single", options: SINGLES_DOUBLES },
      {
        id: "shuttle",
        label: "Shuttle type",
        kind: "single",
        options: [
          { v: "feather", l: "Feather" },
          { v: "nylon", l: "Nylon" },
        ],
      },
      {
        id: "scoring",
        label: "Scoring",
        kind: "single",
        options: [
          { v: "21", l: "21-pt rally" },
          { v: "15", l: "15-pt" },
          { v: "11", l: "11-pt quick" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "rotation", l: "Rotation queue" },
          { v: "skill_balance", l: "Skill balancing" },
          { v: "coaching", l: "Coaching allowed" },
          { v: "ladder", l: "Tournament ladder" },
          { v: "ventilation", l: "Well-ventilated" },
        ],
      },
    ],
  },

  Basketball: {
    aiHint: "Streetball or league? Half-court doubles your run rate.",
    encouragement: ["Run it back.", "Defense is humility.", "Buckets with barakah."],
    groups: [
      {
        id: "court",
        label: "Court",
        kind: "single",
        options: [
          { v: "full", l: "Full court" },
          { v: "half", l: "Half court" },
        ],
      },
      {
        id: "format",
        label: "Format",
        kind: "single",
        options: [
          { v: "3v3", l: "3v3" },
          { v: "4v4", l: "4v4" },
          { v: "5v5", l: "5v5" },
        ],
      },
      { id: "venue", label: "Venue type", kind: "single", options: INDOOR_OUTDOOR },
      {
        id: "style",
        label: "Style",
        kind: "single",
        options: [
          { v: "streetball", l: "Streetball" },
          { v: "league", l: "League" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Match extras",
        kind: "multi",
        options: [
          { v: "shot_clock", l: "Shot clock" },
          { v: "referee", l: "Referee" },
          { v: "team_balance", l: "Team balancing" },
          { v: "stats", l: "Stat tracking" },
          { v: "dunk_friendly", l: "Dunk-friendly rim" },
          { v: "win_streak", l: "Win-streak XP" },
        ],
      },
    ],
  },

  Cricket: {
    aiHint: "Pick your format — T10 burns 90 mins, T20 fills an evening.",
    encouragement: ["Patience at the crease.", "Respect every over.", "Discipline wins matches."],
    groups: [
      {
        id: "format",
        label: "Format",
        kind: "single",
        options: [
          { v: "t10", l: "T10" },
          { v: "t20", l: "T20" },
          { v: "friendly", l: "Friendly" },
        ],
      },
      {
        id: "venue",
        label: "Setting",
        kind: "single",
        options: [
          { v: "nets", l: "Indoor nets" },
          { v: "field", l: "Outdoor field" },
        ],
      },
      {
        id: "ball",
        label: "Ball",
        kind: "single",
        options: [
          { v: "leather", l: "Leather" },
          { v: "tape", l: "Tape ball" },
          { v: "tennis", l: "Tennis ball" },
        ],
      },
      {
        id: "pitch",
        label: "Pitch",
        kind: "single",
        options: [
          { v: "matting", l: "Matting" },
          { v: "turf", l: "Turf" },
          { v: "concrete", l: "Concrete" },
        ],
      },
      {
        id: "extras",
        label: "Match extras",
        kind: "multi",
        options: [
          { v: "umpire", l: "Umpire" },
          { v: "rotation", l: "Bowling rotation" },
          { v: "order", l: "Batting order setup" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
    ],
  },

  Cycling: {
    aiHint: "Hydrate, regroup, and ride with niyyah.",
    encouragement: ["Spin with intention.", "Climb together.", "No rider left behind."],
    groups: [
      {
        id: "type",
        label: "Ride type",
        kind: "single",
        options: [
          { v: "casual", l: "Casual" },
          { v: "training", l: "Training" },
          { v: "long", l: "Long ride" },
        ],
      },
      {
        id: "terrain",
        label: "Terrain",
        kind: "single",
        options: [
          { v: "road", l: "Road" },
          { v: "trail", l: "Trail" },
          { v: "mixed", l: "Mixed" },
        ],
      },
      {
        id: "pace",
        label: "Pace group",
        kind: "single",
        options: [
          { v: "easy", l: "Easy" },
          { v: "moderate", l: "Moderate" },
          { v: "fast", l: "Fast" },
        ],
      },
      {
        id: "time",
        label: "Time of day",
        kind: "single",
        options: [
          { v: "sunrise", l: "Sunrise" },
          { v: "day", l: "Daytime" },
          { v: "night", l: "Night" },
        ],
      },
      {
        id: "extras",
        label: "Safety & extras",
        kind: "multi",
        options: [
          { v: "helmet_req", l: "Helmet required" },
          { v: "water_stops", l: "Water stops" },
          { v: "ai_route", l: "AI route suggestion" },
          { v: "lights_req", l: "Lights required" },
        ],
      },
    ],
  },

  Hiking: {
    aiHint: "Pick a pace your slowest brother can sustain.",
    encouragement: ["Trail with patience.", "Nature is a sign.", "Walk slow, finish strong."],
    groups: [
      {
        id: "difficulty",
        label: "Difficulty",
        kind: "single",
        options: [
          { v: "easy", l: "Easy" },
          { v: "moderate", l: "Moderate" },
          { v: "hard", l: "Hard" },
        ],
      },
      {
        id: "trail",
        label: "Trail type",
        kind: "single",
        options: [
          { v: "loop", l: "Loop" },
          { v: "out_back", l: "Out & back" },
          { v: "summit", l: "Summit" },
          { v: "waterfall", l: "Waterfall" },
        ],
      },
      {
        id: "time",
        label: "Time of day",
        kind: "single",
        options: [
          { v: "sunrise", l: "Sunrise" },
          { v: "day", l: "Daytime" },
          { v: "sunset", l: "Sunset" },
        ],
      },
      {
        id: "pace",
        label: "Group pace",
        kind: "single",
        options: [
          { v: "easy", l: "Easy" },
          { v: "moderate", l: "Moderate" },
          { v: "brisk", l: "Brisk" },
        ],
      },
      {
        id: "extras",
        label: "Safety",
        kind: "multi",
        options: [
          { v: "family", l: "Family friendly" },
          { v: "guided", l: "Guided hike" },
          { v: "checkins", l: "Safety check-ins" },
          { v: "emergency", l: "Emergency contact on" },
        ],
      },
    ],
  },

  Netball: {
    aiHint: "Centre pass-ready — rotations and balanced bibs.",
    encouragement: ["Pass with adab.", "Defend with grace.", "Lift each other."],
    groups: [
      {
        id: "style",
        label: "Style",
        kind: "single",
        options: [
          { v: "casual", l: "Casual" },
          { v: "league", l: "League" },
        ],
      },
      { id: "venue", label: "Venue", kind: "single", options: INDOOR_OUTDOOR },
      {
        id: "duration",
        label: "Match length",
        kind: "single",
        options: [
          { v: "short", l: "30 min" },
          { v: "standard", l: "45 min" },
          { v: "long", l: "60 min" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "team_balance", l: "Team balancing" },
          { v: "rotation", l: "Rotation system" },
          { v: "coach", l: "Coach available" },
        ],
      },
    ],
  },

  Padel: {
    aiHint: "Glass courts reward patience and net pressure.",
    encouragement: ["Patience wins points.", "Move as a pair.", "Glass court, sharp focus."],
    groups: [
      {
        id: "format",
        label: "Format",
        kind: "single",
        options: [
          { v: "doubles", l: "Doubles" },
          { v: "casual", l: "Casual mix" },
        ],
      },
      { id: "venue", label: "Venue", kind: "single", options: INDOOR_OUTDOOR },
      {
        id: "court",
        label: "Glass court",
        kind: "single",
        options: [
          { v: "panoramic", l: "Panoramic" },
          { v: "standard", l: "Standard" },
          { v: "single", l: "Single" },
        ],
      },
      {
        id: "match",
        label: "Match format",
        kind: "single",
        options: [
          { v: "best_of_3", l: "Best of 3" },
          { v: "americano", l: "Americano" },
          { v: "mexicano", l: "Mexicano" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "rotation", l: "Rotation queue" },
          { v: "court_share", l: "Court sharing" },
          { v: "coaching", l: "Coaching mode" },
        ],
      },
    ],
  },

  Pickleball: {
    aiHint: "Open play queues keep dinks flowing.",
    encouragement: ["Soft hands, soft hearts.", "Stay at the kitchen.", "Play kind, play sharp."],
    groups: [
      { id: "format", label: "Format", kind: "single", options: SINGLES_DOUBLES },
      { id: "venue", label: "Venue", kind: "single", options: INDOOR_OUTDOOR },
      {
        id: "paddle",
        label: "Paddle level",
        kind: "single",
        options: [
          { v: "beginner", l: "Beginner" },
          { v: "intermediate", l: "Intermediate" },
          { v: "advanced", l: "Advanced" },
        ],
      },
      {
        id: "play",
        label: "Play style",
        kind: "single",
        options: [
          { v: "casual", l: "Casual" },
          { v: "ranked", l: "Ranked" },
        ],
      },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "open_queue", l: "Open play queue" },
          { v: "rotation", l: "Match rotation" },
          { v: "beginner_friendly", l: "Beginner friendly" },
        ],
      },
    ],
  },

  Rugby: {
    aiHint: "Touch keeps it sharp; contact builds the warriors.",
    encouragement: [
      "Forward together.",
      "Discipline before contact.",
      "Brotherhood under pressure.",
    ],
    groups: [
      {
        id: "style",
        label: "Style",
        kind: "single",
        options: [
          { v: "touch", l: "Touch rugby" },
          { v: "contact", l: "Contact" },
        ],
      },
      {
        id: "size",
        label: "Team size",
        kind: "single",
        options: [
          { v: "7s", l: "7s" },
          { v: "10s", l: "10s" },
          { v: "15s", l: "15s" },
        ],
      },
      {
        id: "session",
        label: "Session type",
        kind: "single",
        options: [
          { v: "training", l: "Training" },
          { v: "matchday", l: "Matchday" },
        ],
      },
      {
        id: "pitch",
        label: "Pitch condition",
        kind: "single",
        options: [
          { v: "dry", l: "Dry" },
          { v: "wet", l: "Wet" },
          { v: "muddy", l: "Muddy" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "tactical", l: "Tactical drills" },
          { v: "scrum", l: "Scrum practice" },
          { v: "coach", l: "Coach mode" },
        ],
      },
    ],
  },

  Running: {
    aiHint: "Pick a pace you can finish strong on.",
    encouragement: ["One step at a time.", "Run with niyyah.", "Pace is patience."],
    groups: [
      {
        id: "type",
        label: "Run type",
        kind: "single",
        options: [
          { v: "casual", l: "Casual" },
          { v: "tempo", l: "Tempo" },
          { v: "long", l: "Long run" },
          { v: "marathon_prep", l: "Marathon prep" },
        ],
      },
      {
        id: "terrain",
        label: "Terrain",
        kind: "single",
        options: [
          { v: "road", l: "Road" },
          { v: "trail", l: "Trail" },
          { v: "track", l: "Track" },
        ],
      },
      {
        id: "distance",
        label: "Distance target",
        kind: "single",
        options: [
          { v: "5k", l: "5K" },
          { v: "10k", l: "10K" },
          { v: "half", l: "Half" },
          { v: "open", l: "Open" },
        ],
      },
      {
        id: "time",
        label: "Time of day",
        kind: "single",
        options: [
          { v: "sunrise", l: "Sunrise" },
          { v: "day", l: "Day" },
          { v: "night", l: "Night" },
        ],
      },
      {
        id: "extras",
        label: "Extras",
        kind: "multi",
        options: [
          { v: "warmup", l: "Warmup mode" },
          { v: "recovery", l: "Recovery pace" },
          { v: "ai_pacing", l: "AI pacing" },
        ],
      },
    ],
  },

  "Sepak Takraw": {
    aiHint: "Net height shapes the spectacle.",
    encouragement: ["Flight with intention.", "Trust your kicks.", "Brotherhood in mid-air."],
    groups: [
      { id: "venue", label: "Court", kind: "single", options: INDOOR_OUTDOOR },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "net",
        label: "Net height",
        kind: "single",
        options: [
          { v: "regulation", l: "Regulation" },
          { v: "lowered", l: "Lowered" },
        ],
      },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "rotation", l: "Team rotation" },
          { v: "tournament", l: "Tournament style" },
          { v: "skill_balance", l: "Skill balancing" },
        ],
      },
    ],
  },

  "Table Tennis": {
    aiHint: "Reaction sport — keep rotations quick.",
    encouragement: ["Read the spin.", "Stay light.", "Patience between points."],
    groups: [
      { id: "format", label: "Format", kind: "single", options: SINGLES_DOUBLES },
      {
        id: "spin",
        label: "Spin intensity",
        kind: "single",
        options: [
          { v: "light", l: "Light" },
          { v: "medium", l: "Medium" },
          { v: "heavy", l: "Heavy" },
        ],
      },
      {
        id: "scoring",
        label: "Score format",
        kind: "single",
        options: [
          { v: "best_of_5", l: "Best of 5" },
          { v: "best_of_7", l: "Best of 7" },
          { v: "single", l: "Single game" },
        ],
      },
      {
        id: "paddle",
        label: "Paddle level",
        kind: "single",
        options: [
          { v: "beginner", l: "Beginner" },
          { v: "intermediate", l: "Intermediate" },
          { v: "advanced", l: "Advanced" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [{ v: "rotation", l: "Rotation queue" }],
      },
    ],
  },

  Tennis: {
    aiHint: "Surface dictates rallies. Tie-breaks save the evening.",
    encouragement: ["First serve, first niyyah.", "Stay long in rallies.", "Footwork is fitness."],
    groups: [
      { id: "format", label: "Format", kind: "single", options: SINGLES_DOUBLES },
      {
        id: "surface",
        label: "Surface",
        kind: "single",
        options: [
          { v: "hard", l: "Hard" },
          { v: "clay", l: "Clay" },
          { v: "grass", l: "Grass" },
        ],
      },
      { id: "venue", label: "Venue", kind: "single", options: INDOOR_OUTDOOR },
      {
        id: "match",
        label: "Match",
        kind: "single",
        options: [
          { v: "one_set", l: "1 set" },
          { v: "best_of_3", l: "Best of 3" },
          { v: "pro_set", l: "Pro set" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "tiebreak", l: "Tie-break mode" },
          { v: "coaching", l: "Coaching mode" },
          { v: "ladder", l: "Competitive ladder" },
        ],
      },
    ],
  },

  Volleyball: {
    aiHint: "Beach or indoor sets the whole vibe.",
    encouragement: ["Set with care.", "Spike with respect.", "Cover for your brother."],
    groups: [
      {
        id: "venue",
        label: "Venue",
        kind: "single",
        options: [
          { v: "indoor", l: "Indoor" },
          { v: "beach", l: "Beach" },
        ],
      },
      {
        id: "format",
        label: "Match format",
        kind: "single",
        options: [
          { v: "best_of_3", l: "Best of 3" },
          { v: "best_of_5", l: "Best of 5" },
          { v: "single", l: "Single set" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "spike",
        label: "Spike intensity",
        kind: "single",
        options: [
          { v: "controlled", l: "Controlled" },
          { v: "competitive", l: "Competitive" },
          { v: "powerful", l: "Powerful" },
        ],
      },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "rotation", l: "Rotation enabled" },
          { v: "team_balance", l: "Team balancing" },
          { v: "referee", l: "Referee" },
        ],
      },
    ],
  },

  "Gym/Fitness": {
    aiHint: "Pick a focus — HIIT, lifting, mobility.",
    encouragement: [
      "Strength with humility.",
      "Every rep is dhikr.",
      "Show up. That's half the work.",
    ],
    groups: [
      {
        id: "focus",
        label: "Focus",
        kind: "single",
        options: [
          { v: "hiit", l: "HIIT" },
          { v: "lifting", l: "Lifting" },
          { v: "mobility", l: "Mobility" },
          { v: "circuit", l: "Circuit" },
        ],
      },
      { id: "intensity", label: "Intensity", kind: "single", options: INTENSITY },
      {
        id: "extras",
        label: "Setup",
        kind: "multi",
        options: [
          { v: "coach", l: "Coach led" },
          { v: "warmup", l: "Warmup included" },
          { v: "cooldown", l: "Cooldown included" },
        ],
      },
    ],
  },
};

/* ─── Helpers ──────────────────────────────────────────────────────── */

const ALLOWED_NAMES = new Set<string>(ALLOWED_SPORTS as readonly string[]);

export type SportSettingsValue = Record<string, string | string[] | boolean>;

export function getSportSchema(sportName?: string | null): SportSettingsSchema | null {
  if (!sportName) return null;
  return SPORT_SETTINGS[sportName] ?? null;
}

/**
 * Sensible per-sport defaults so the panel never starts empty.
 * - single: pick the middle option (balanced) when present, else first.
 * - multi: empty (opt-in).
 * - toggle: false.
 * Stable & pure so client + server agree.
 */
export function getDefaultSportSettings(sportName?: string | null): SportSettingsValue {
  const schema = getSportSchema(sportName);
  if (!schema) return {};
  const out: SportSettingsValue = {};
  for (const g of schema.groups) {
    if (g.kind === "single" && g.options?.length) {
      // Prefer "balanced", "medium", "standard", "moderate" if available,
      // otherwise pick the middle option for a neutral starting point.
      const preferred = ["balanced", "medium", "standard", "moderate", "casual"];
      const found = g.options.find((o) => preferred.includes(o.v));
      out[g.id] = (found ?? g.options[Math.floor(g.options.length / 2)]).v;
    } else if (g.kind === "toggle") {
      out[g.id] = false;
    }
    // multi → leave unset (no defaults)
  }
  return out;
}

/**
 * Client + server safe: strip unknown keys & values from incoming
 * sport_settings using the registry. Never throws.
 */
export function sanitizeSportSettings(
  sportName: string | null | undefined,
  input: unknown,
): SportSettingsValue {
  if (!sportName || !ALLOWED_NAMES.has(sportName)) return {};
  const schema = SPORT_SETTINGS[sportName];
  if (!schema) return {};
  const src = (input && typeof input === "object" ? (input as Record<string, unknown>) : {}) ?? {};
  const out: SportSettingsValue = {};
  for (const group of schema.groups) {
    const raw = src[group.id];
    if (raw == null) continue;
    if (group.kind === "toggle") {
      out[group.id] = !!raw;
    } else if (group.kind === "single") {
      if (typeof raw !== "string") continue;
      if (group.options?.some((o) => o.v === raw)) out[group.id] = raw;
    } else if (group.kind === "multi") {
      if (!Array.isArray(raw)) continue;
      const valid = new Set(group.options?.map((o) => o.v) ?? []);
      const cleaned = Array.from(
        new Set(raw.filter((v): v is string => typeof v === "string" && valid.has(v))),
      ).slice(0, 16);
      if (cleaned.length) out[group.id] = cleaned;
    }
  }
  return out;
}

/**
 * Returns a record of { groupId: humanError } for invalid combinations so
 * the UI can block submit BEFORE we round-trip. Empty object = valid.
 *
 * Rules enforced here (in addition to schema-level type/shape checks):
 *  - keys/values must match the registry (unknown ones are flagged)
 *  - multi-select must contain at most 16 items
 *  - mutually exclusive Football extras: `gk_required` requires not also
 *    selecting `tactical` (a tactics-only drill shouldn't demand a GK).
 *  - Futsal: `fly_keeper` + `shoes_req` is fine, but `press` requires
 *    `rotation` (pressing styles need a defined rotation).
 *  - Cricket: `t10` format + `leather` ball combo is rejected — leather T10
 *    isn't a real format. Friendly only allows tape/tennis balls.
 */
export function validateSportSettings(
  sportName: string | null | undefined,
  input: unknown,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!sportName) return errors;
  const schema = getSportSchema(sportName);
  if (!schema) return errors;
  const src = input && typeof input === "object" ? (input as Record<string, unknown>) : {};

  // Generic schema validation
  for (const group of schema.groups) {
    const raw = src[group.id];
    if (raw == null) continue;
    if (group.kind === "single") {
      if (typeof raw !== "string") {
        errors[group.id] = `${group.label}: invalid value`;
      } else if (!group.options?.some((o) => o.v === raw)) {
        errors[group.id] = `${group.label}: "${raw}" is not allowed`;
      }
    } else if (group.kind === "multi") {
      if (!Array.isArray(raw)) {
        errors[group.id] = `${group.label}: expected a list`;
      } else {
        const valid = new Set(group.options?.map((o) => o.v) ?? []);
        const bad = raw.filter((v) => typeof v !== "string" || !valid.has(v as string));
        if (bad.length) errors[group.id] = `${group.label}: invalid option(s)`;
        if (raw.length > 16) errors[group.id] = `${group.label}: too many selected (max 16)`;
      }
    } else if (group.kind === "toggle") {
      if (typeof raw !== "boolean") errors[group.id] = `${group.label}: must be yes/no`;
    }
  }

  // Sport-specific cross-field rules
  const arr = (k: string) =>
    Array.isArray(src[k])
      ? ((src[k] as unknown[]).filter((v) => typeof v === "string") as string[])
      : [];
  const str = (k: string) => (typeof src[k] === "string" ? (src[k] as string) : null);

  if (sportName === "Football") {
    const extras = arr("extras");
    if (extras.includes("gk_required") && extras.includes("tactical")) {
      errors.extras = "Tactical sessions don't require a dedicated GK — pick one.";
    }
  }
  if (sportName === "Futsal") {
    const extras = arr("extras");
    if (extras.includes("press") && !extras.includes("rotation")) {
      errors.extras = "Pressing style needs a rotation system — enable rotation.";
    }
  }
  if (sportName === "Cricket") {
    const format = str("format");
    const ball = str("ball");
    if (format === "t10" && ball === "leather") {
      errors.ball = "Leather T10 isn't supported — pick tape or tennis ball.";
    }
    if (format === "friendly" && ball === "leather") {
      errors.ball = "Friendly games use tape or tennis ball.";
    }
  }
  if (sportName === "Cycling") {
    const time = str("time");
    const extras = arr("extras");
    if (time === "night" && !extras.includes("lights_req")) {
      errors.extras = "Night rides require lights — enable Lights required.";
    }
  }
  if (sportName === "Hiking") {
    const diff = str("difficulty");
    const extras = arr("extras");
    if (diff === "hard" && extras.includes("family")) {
      errors.extras = "Hard hikes can't be marked family-friendly.";
    }
  }
  if (sportName === "Volleyball") {
    const venue = str("venue");
    const spike = str("spike");
    if (venue === "beach" && spike === "powerful") {
      errors.spike = "Beach volleyball can't run powerful spike intensity safely.";
    }
  }

  return errors;
}

export function isSportSettingsValid(
  sportName: string | null | undefined,
  input: unknown,
): boolean {
  return Object.keys(validateSportSettings(sportName, input)).length === 0;
}
