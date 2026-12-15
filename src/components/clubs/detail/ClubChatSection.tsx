import { Link } from "@tanstack/react-router";
import { MessageSquare, ArrowRight, Lock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { isClubMember, type Authority } from "@/lib/club-authority";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { SectionStateView } from "./SectionStateView";

export interface ClubChatSectionProps {
  clubId: string;
  authority: Authority;
  state: SectionState;
  reason?: UnavailableReason;
  onRetry?: () => void;
}

export function ClubChatSection({
  clubId,
  authority,
  state,
  reason,
  onRetry,
}: ClubChatSectionProps) {
  const { t } = useI18n();

  return (
    <SectionStateView
      title={t("club.section.club_chat")}
      state={state}
      reason={reason}
      onRetry={onRetry}
    >
      <div
        data-testid="club-chat-section"
        className="rounded-2xl border border-border bg-card/60 p-4 transition-colors hover:border-gold/30"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-gold">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-pearl">
                {t("club.chat.title")}
              </h3>
              <p className="text-xs text-mist">
                {t("club.chat.subtitle")}
              </p>
            </div>
          </div>
          {isClubMember(authority) ? (
            <Link
              to="/clubs/$clubId/chat"
              params={{ clubId }}
              data-testid="open-club-chat-btn"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold text-gold transition-colors hover:bg-gold/20"
            >
              <span>{t("club.chat.open")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            // Club chat is members-only. A visitor was offered an "Open chat"
            // button that led to a locked room, so the card now says what the
            // door is instead of opening onto nothing.
            <span
              data-testid="club-chat-members-only"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
            >
              <Lock className="h-3 w-3" />
              {t("club.chat.membersOnly")}
            </span>
          )}
        </div>
      </div>
    </SectionStateView>
  );
}
