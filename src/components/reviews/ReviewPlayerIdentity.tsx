import type { PublicPlayer } from "@/lib/session-review/public-projections";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";

/**
 * The canonical ILWIR tier ring carries membership visually; never print
 * "free", "plus", "pro" or "elite" beside reviewer/player names.
 * An unpublished profile retains its existing anonymous fallback.
 */
export function ReviewPlayerIdentity({
  profile,
  fallback = "ILWIR player",
}: {
  profile?: PublicPlayer | null;
  fallback?: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {profile ? (
        <AvatarTier
          userId={null}
          avatarUrl={profile.avatar_url}
          displayName={profile.display_name}
          tier={asDisplayTier(profile.display_tier)}
          size={32}
          noOpen
        />
      ) : null}
      <span className="min-w-0 break-words">{profile?.display_name ?? fallback}</span>
    </span>
  );
}
