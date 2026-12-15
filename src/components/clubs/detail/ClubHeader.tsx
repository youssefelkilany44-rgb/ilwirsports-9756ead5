import { useState } from "react";
import { Share2, Pencil, Camera } from "lucide-react";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { clubBannerGradient } from "@/lib/club-crest";
import { ClubShareSheet } from "@/components/clubs/ClubShareSheet";
import { BackButton } from "@/components/navigation/BackButton";
import { StaffClubChip } from "@/components/staff/StaffClubChip";
import { ClubPrimaryAction } from "./ClubPrimaryAction";
import { canManageClub, type Authority } from "@/lib/club-authority";
import { useI18n } from "@/lib/i18n";
import { ClubEditSheet } from "./ClubEditSheet";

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
  onClubUpdated?: () => void;
}

/**
 * Contract C3 / FR-005, FR-006, FR-007 — Club Header Component.
 * Shows crest, name, sport, city/region, member count, recruiting status.
 * FR-006: Collapses when no club banner/image exists so no banner space is reserved.
 * S-X27..S-X30: Strava-style controls for club edit (owner and admin gated).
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
  onClubUpdated,
}: ClubHeaderProps) {
  const { t } = useI18n();
  const [shareOpen, setShareOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editFocus, setEditFocus] = useState<"details" | "crest" | "banner">("details");

  const canManage = canManageClub(authority);

  const openEdit = (section: "details" | "crest" | "banner") => {
    setEditFocus(section);
    setEditOpen(true);
  };

  const hasBanner = !!club.banner_url;
  const joinPolicy = (club.join_policy ?? "open") as "open" | "request" | "closed";
  const isClosed = joinPolicy === "closed" || club.is_recruiting === false;
  const needsRequest = !isClosed && joinPolicy === "request";
  const bannerBackClass =
    "absolute start-4 top-[max(env(safe-area-inset-top),1rem)] ml-0 bg-black/45 text-pearl ring-1 ring-white/15 backdrop-blur-md hover:bg-black/65 hover:ring-gold/40";
  const compactBackClass =
    "bg-card/80 text-pearl ring-1 ring-border/70 backdrop-blur-md hover:bg-card";

  return (
    <div>
      {/* Top Banner or Compact Bar */}
      {hasBanner ? (
        <div
          className="relative h-44 w-full bg-cover bg-center"
          style={{ backgroundImage: `url(${club.banner_url})` }}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background/80" />
          <BackButton fallbackTo="/clubs" className={bannerBackClass} />
          {canManage && (
            <button
              type="button"
              onClick={() => openEdit("banner")}
              aria-label="Change cover banner"
              title="Cover: 1200x400px (3:1)"
              className="absolute top-4 right-5 flex items-center gap-1.5 rounded-full border border-border/60 bg-background/80 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-pearl hover:bg-background transition-colors shadow-sm"
              data-testid="edit-banner-button"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Change cover</span>
            </button>
          )}
        </div>
      ) : (
        <div className="relative pt-4 px-5 flex items-center justify-between">
          <BackButton fallbackTo="/clubs" className={compactBackClass} />
          {canManage && (
            <button
              type="button"
              onClick={() => openEdit("banner")}
              aria-label="Add cover banner"
              title="Cover: 1200x400px (3:1)"
              className="flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-2.5 py-1 text-xs font-semibold text-mist hover:text-pearl transition-colors"
              data-testid="edit-banner-button"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Add cover</span>
            </button>
          )}
        </div>
      )}

      {/* R74: Put the name and actions on an opaque surface. The old -mt-12
          lifted the entire heading into the busy banner image and hid text
          behind the photo artwork on narrow screens. Overlap the card edge,
          never the words, and retain the real cover and crest. */}
      <div
        data-testid="club-hero-information"
        className={hasBanner
          ? "relative z-10 mx-4 -mt-5 rounded-3xl border border-border/70 bg-background px-4 pb-4 pt-4 shadow-elegant sm:mx-5 sm:px-5"
          : "relative z-10 mt-2 px-5"}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-3">
          <div className="flex min-w-0 flex-1 items-end gap-3">
            <div className="relative grid h-20 w-20 shrink-0 place-items-center overflow-visible rounded-3xl border-4 border-background bg-graphite shadow-elegant">
              <div className="h-full w-full overflow-hidden rounded-2xl grid place-items-center">
                <ClubCrest club={club} size={80} />
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => openEdit("crest")}
                  aria-label="Change club crest"
                  title="Crest: 400x400px (1:1)"
                  className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-background border border-border text-mist hover:text-pearl shadow-md transition-colors"
                  data-testid="edit-crest-button"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-pearl break-words line-clamp-2">{club.name}</h1>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEdit("details")}
                    aria-label="Edit club"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-mist hover:text-pearl hover:bg-card border border-transparent hover:border-border transition-colors"
                    data-testid="edit-club-button"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-mist">
                {club.sport?.name ? (
                  <span className="rounded-full bg-card/70 px-2 py-0.5 text-pearl capitalize">
                    {club.sport.name}
                  </span>
                ) : null}
                <span>{t("clubs.count.members", { count: club.member_count ?? 0 })}</span>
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

      {canManage && editOpen && (
        <ClubEditSheet
          club={club}
          open={editOpen}
          initialFocusSection={editFocus}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            onClubUpdated?.();
            onRetry?.();
          }}
        />
      )}
    </div>
  );
}
