export const COMPETITION_ROLES = ["admin", "super_admin", "tournament_manager"] as const;

export async function hasCompetitionRole(
  check: (
    role: (typeof COMPETITION_ROLES)[number],
  ) => Promise<{ data: unknown; error: { message: string } | null }>,
): Promise<boolean> {
  for (const role of COMPETITION_ROLES) {
    const { data, error } = await check(role);
    if (error) throw new Error(`Could not verify competition role: ${error.message}`);
    if (data === true) return true;
  }
  return false;
}
