import type { PublicPlayer } from "@/lib/session-review/public-projections";
export function ReviewPlayerIdentity({ profile, fallback = "ILWIR player" }: { profile?: PublicPlayer | null; fallback?: string }) {
  return <span className="inline-flex min-w-0 items-center gap-2">
    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" loading="lazy" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : null}
    <span className="min-w-0 break-words">{profile?.display_name ?? fallback}{profile?.display_tier ? <span className="ml-2 text-xs text-gold">{profile.display_tier}</span> : null}</span>
  </span>;
}