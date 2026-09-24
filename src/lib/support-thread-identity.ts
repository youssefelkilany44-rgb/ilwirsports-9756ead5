export type SupportProfile = {
  id: string;
  display_name: string | null;
  username: string | null;
};

export type SupportThreadIdentityRow = {
  id: string;
  user_id: string;
  last_message_at: string;
  admin_unread_count: number;
  status: string;
  display_name?: string | null;
  username?: string | null;
};

export function supportThreadLabel(
  thread: Pick<SupportThreadIdentityRow, "user_id" | "display_name" | "username">,
): string {
  const displayName = thread.display_name?.trim();
  if (displayName) return displayName;
  const username = thread.username?.trim();
  if (username) return `@${username.replace(/^@/, "")}`;
  return `Account ${thread.user_id.slice(0, 8)}`;
}

export function mergeSupportThreadProfiles(
  rows: SupportThreadIdentityRow[],
  profiles: SupportProfile[],
): SupportThreadIdentityRow[] {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  return rows.map((row) => {
    const profile = byId.get(row.user_id);
    return {
      ...row,
      display_name: profile?.display_name ?? null,
      username: profile?.username ?? null,
    };
  });
}
