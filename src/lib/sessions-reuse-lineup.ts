/**
 * Only structural team settings are reusable. Never copy user IDs,
 * participation/seat assignments, payments, or old WhatsApp invite links.
 */
export type ReusableLineup = {
  enabled: boolean;
  teamCount: 2 | 3 | 4;
  formationName: string | null;
  teamNames?: string[];
};
export function sanitizeReusableLineup(row: unknown): ReusableLineup | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const source = row as Record<string, unknown>;
  const n = Number(source.team_count);
  if (n !== 2 && n !== 3 && n !== 4) return null;
  const formationName =
    typeof source.formation === "string" &&
    /^[0-9]+(?:-[0-9]+){1,4}$/.test(source.formation) &&
    source.formation.length <= 24
      ? source.formation
      : null;
  const rawTeams = Array.isArray(source.teams) ? source.teams : [];
  const names = Array.from({ length: n }, (_, i) => {
    const item = rawTeams[i];
    const raw = item && typeof item === "object" && !Array.isArray(item)
      ? (item as Record<string, unknown>).name
      : null;
    return typeof raw === "string"
      ? [...raw.trim()].filter((char) => char.charCodeAt(0) >= 32).join("").slice(0, 24)
      : "";
  });
  return {
    enabled: source.enabled === true,
    teamCount: n,
    formationName,
    ...(names.some(Boolean) ? { teamNames: names } : {}),
  };
}
