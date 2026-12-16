import { UserRound } from "lucide-react";
import { PlayerChip } from "@/components/identity/PlayerChip";

export interface ClubOrganiser {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
  display_tier?: string | null;
}

/**
 * Who runs this club.
 *
 * Every app a futsal player has used before names the person in charge on the
 * club page (Strava shows owner and admins, Spond names admins, Heja lists
 * coaches, Reclub names its organisers). Our Crew & Leadership section showed
 * roles and counts but no name, which is the fastest way for a club page to
 * read as a placeholder. This strip sits under the header on every tab, so the
 * answer is one glance rather than a trip to the roster.
 *
 * The person is clubs.owner_id, read from the owning record, and the chip opens
 * their profile.
 */
export function Organiser({ organiser }: { organiser: ClubOrganiser | null | undefined }) {
  if (!organiser?.id) return null;
  return (
    <div className="mx-5 mt-4 rounded-2xl border border-border bg-card/60 px-3.5 py-2.5">
      <div className="flex items-center gap-2">
        <UserRound className="h-3 w-3 text-gold" aria-hidden />
        <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
          Organiser
        </span>
      </div>
      <div className="mt-1.5">
        <PlayerChip
          userId={organiser.id}
          displayName={organiser.display_name ?? "Club organiser"}
          avatarUrl={organiser.avatar_url ?? undefined}
          tier={(organiser.display_tier as any) ?? undefined}
          size="md"
        />
      </div>
    </div>
  );
}
