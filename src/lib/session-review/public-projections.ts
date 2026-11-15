export type PublicPlayer = { display_name: string; avatar_url: string | null; display_tier: string | null };
export type ProfileProjection = { id: string; is_public?: boolean; display_name?: string | null; avatar_url?: string | null; display_tier?: string | null };
export function publicPlayer(profile?: ProfileProjection): PublicPlayer | null {
  if (profile?.is_public !== true) return null;
  return { display_name: profile.display_name?.trim() || "ILWIR player",
    avatar_url: typeof profile.avatar_url === "string" && /^https:\/\//.test(profile.avatar_url) ? profile.avatar_url : null,
    display_tier: profile.display_tier || null };
}
export function publicReviewProjection<T extends { reviewer_id?: string | null }>(row: T, profiles: ProfileProjection[]) {
  const { reviewer_id, ...safe } = row;
  return { ...safe, profile: publicPlayer(profiles.find(p => p.id === reviewer_id)) };
}
export function safeGalleryPath(path: unknown, albumId: string): path is string {
  if (typeof path !== "string" || path.length > 512) return false;
  const parts = path.split("/");
  return parts.length === 3 && /^[0-9a-f-]{36}$/i.test(parts[0]) && parts[1] === albumId
    && /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(parts[2]);
}