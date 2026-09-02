import { useState } from "react";
import { Share2 } from "lucide-react";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { clubBannerGradient } from "@/lib/club-crest";
import { ClubShareSheet } from "@/components/clubs/ClubShareSheet";
import { BackButton } from "@/components/navigation/BackButton";
import { StaffClubChip } from "@/components/staff/StaffClubChip";
import { ClubPrimaryAction } from "./ClubPrimaryAction";
import type { Authority } from "@/lib/club-authority";
import { useI18n } from "@/lib/i18n";

export interface ClubHeaderProps {
  club: {
    id: string;
    name: string;
    slug?: string | null;
    banner_url?: string | null;
    logo_url?: string | null;
    member_count?: number | null;
    region?: string | null;
    description?: string | null;
    reliability_pct?: number | null;
    is_recruiting?: boolean | null;
    join_policy?: string | null;
    sport?: { id: string; name: string; slug?: string } | null;
  };
  authority: Authority;
  upcomingCount?: number;
  hasPaidPlans?: boolean;
  joinRequestStatus?: "pending" | "approved" | "declined" | null;
  busy?: boolean;
  onRetry?: () => void;
  onToggleMembership?: () => void;
  onRequestOpen?: () => void;
  onWithdrawRequest?: () => void;
  onFeeSheetOpen?: () => void;
}

/**
 * Contract C3 / FR-005, FR-006, FR-007 — Club Header Component.
 * Shows crest, name, sport, city/region, member count, recruiting status.
 * FR-006: Collapses when no club banner/image exists so no banner space is reserved.
 */
export function ClubHeader({
  club,
  authority,
  upcomingCount = 0,
  hasPaidPlans = false,
  joinRequestStatus = null,
  busy = false,
  onRetry,
  onToggleMembership,
  onRequestOpen,
  onWithdrawRequest,
  onFeeSheetOpen,
}: ClubHeaderProps) {
  const { t } = useI18n();
  const [shareOpen, setShareOpen] = useState(false);

  const hasBanner = !!club.banner_url;
  const joinPolicy = (club.join_policy ?? "open") as "open" | "request" | "closed";
  const isClosed = joinPolicy === "closed" || club.is_recruiting === false;
  const needsRequest = !isClosed && joinPolicy === "request";

  return (
    <div>
      {/* Top Banner or Compact Bar */}
      {hasBanner ? (
        <div
          className="relative h-44 w-full bg-cover bg-center"
          style={{ backgroundImage: `url(${club.banner_url})` }}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background/80" />
          <BackButton fallbackTo="/clubs" />
        </div>
      ) : (
        <div className="relative pt-4 px-5 flex items-center justify-between">
          <BackButton fallbackTo="/clubs" />
        </div>
      )}

      {/* Hero Block */}
      <div className={`${hasBanner ? "-mt-12" : "mt-2"} px-5`}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-3">
          <div className="flex min-w-0 flex-1 items-end gap-3">
            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-3xl border-4 border-background bg-graphite shadow-elegant">
              <ClubCrest club={club} size={80} />
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <h1 className="font-display text-2xl font-bold text-pearl break-words line-clamp-2">{club.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-mist">
                {club.sport?.name ? (
                  <span className="rounded-full bg-card/70 px-2 py-0.5 text-pearl capitalize">
                    {club.sport.name}
                  </span>
                ) : null}
                <span>{club.member_count ?? 0} members</span>
                {typeof club.reliability_pct === "number" ? (
                  <span className="rounded-full border border-mist/25 bg-card px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
                    {t("clubs.reliability", { percent: club.reliability_pct })}
                  </span>
                ) : null}
                {club.region ? <span>· {club.region}</span> : null}
                {upcomingCount > 0 ? <span>· {upcomingCount} upcoming</span> : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share club"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl transition-colors"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>

          <div className="flex shrink-0 justify-end sm:pb-1">
            <ClubPrimaryAction
              clubId={club.id}
              authority={authority}
              isClosed={isClosed}
              hasPaidPlans={hasPaidPlans}
              needsRequest={needsRequest}
              joinRequestStatus={joinRequestStatus}
              busy={busy}
              onRetry={onRetry}
              onToggleMembership={onToggleMembership}
              onRequestOpen={onRequestOpen}
              onWithdrawRequest={onWithdrawRequest}
              onFeeSheetOpen={onFeeSheetOpen}
            />
          </div>
        </div>

        {club.description && (
          <p className="mt-3 text-sm leading-relaxed text-mist">{club.description}</p>
        )}

        <div className="mt-2">
          <StaffClubChip clubId={club.id} />
        </div>
      </div>

      {shareOpen && (
        <ClubShareSheet
          club={club}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
