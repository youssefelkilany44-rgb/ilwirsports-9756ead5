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
