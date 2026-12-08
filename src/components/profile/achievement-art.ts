// v2 achievement medallion art (shield SVGs). Keyed by achievement id (snake_case).
// Falls back to the lucide icon in AchievementBadges when an id has no art.
const files = import.meta.glob("@/assets/achievements/ach-*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const byId: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) {
  const m = path.match(/ach-([a-z0-9-]+)\.svg$/);
  if (m) byId[m[1].replace(/-/g, "_")] = url;
}

export function achievementArt(id: string): string | undefined {
  return byId[id];
}

// DB achievement codes (Top Badges, /rewards/achievements) -> best-fit v2 emblem.
const CODE_TO_ART: Record<string, string> = {
  sess_first_steps: "reliable_player",
  sess_regular: "iron_attendance",
  sess_dedicated: "iron_attendance",
  sess_legend: "iron_attendance",
  sess_night_owl: "night_runner",
  host_first: "host_debut",
  host_rising: "host_debut",
  host_builder: "community_builder",
  host_hall_of_fame: "community_builder",
  host_packed_house: "community_builder",
  soc_seed: "brotherhood_builder",
  soc_network: "brotherhood_builder",
  soc_viral: "community_builder",
  soc_leader: "squad_leader",
  soc_club_founder: "squad_leader",
  soc_club_member5: "brotherhood_builder",
  comp_mvp_1: "first_mvp",
  comp_star_player: "mvp_legend",
  streak_3: "seven_day_fire",
  streak_7: "seven_day_fire",
  streak_14: "seven_day_fire",
  streak_30: "seven_day_fire",
  deen_dawn_breaker: "reliable_player",
  deen_spiritual_athlete: "reliable_player",
  weather_rain_or_shine: "iron_body",
  rank_top_100: "squad_leader",
  rank_top_10: "mvp_legend",
  rank_top_3: "mvp_legend",
  rank_top_1: "mvp_legend",
};
const PREFIX_TO_ART: [string, string][] = [
  ["sess_", "iron_attendance"],
  ["host_", "host_debut"],
  ["soc_", "brotherhood_builder"],
  ["comp_", "first_mvp"],
  ["streak_", "seven_day_fire"],
  ["rank_", "mvp_legend"],
];

/** Art for a DB achievement code. Always returns a shield (never the old lucide icon). */
export function achievementArtForCode(code: string): string | undefined {
  const id = CODE_TO_ART[code] ?? PREFIX_TO_ART.find(([p]) => code.startsWith(p))?.[1] ?? "reliable_player";
  return byId[id];
}
