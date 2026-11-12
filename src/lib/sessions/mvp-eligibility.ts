/** MVP eligibility is based on actual joined/attended roster membership, not QR attendance. */
export type MvpRosterMember = { user_id: string | null; status: string | null };

export function eligibleMvpPlayerIds(
  members: ReadonlyArray<MvpRosterMember>,
  hostId: string | null,
): string[] {
  const eligible = new Set<string>();
  for (const member of members) {
    if (!member.user_id || member.user_id === hostId) continue;
    if (member.status === "joined" || member.status === "attended") eligible.add(member.user_id);
  }
  return [...eligible].sort();
}

export function canCastMvpBallot(
  userId: string | null,
  hostId: string | null,
  eligiblePlayerIds: ReadonlyArray<string>,
): boolean {
  return !!userId && (userId === hostId || eligiblePlayerIds.includes(userId));
}
