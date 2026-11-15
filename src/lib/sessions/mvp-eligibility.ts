/** MVP nomination requires joined/attended roster membership, including a playing host; voting never requires QR proof. */
export type MvpRosterMember = { user_id: string | null; status: string | null };

export function eligibleMvpPlayerIds(
  members: ReadonlyArray<MvpRosterMember>,
  _hostId: string | null,
): string[] {
  const eligible = new Set<string>();
  for (const member of members) {
    if (!member.user_id) continue;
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
