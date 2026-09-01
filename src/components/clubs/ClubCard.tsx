/**
 * ClubCard — one club, rendered the same way everywhere it appears.
 *
 * "My clubs" and "Explore" used to be two different card shapes reading two
 * different subsets of the row, so the same club looked like a different club
 * depending on which rail you found it in. One card, one contract: whatever the
 * server projects, this renders.
 *
 * Purely presentational — no query, no router state beyond the link — so it
 * can be rendered in a test. The Clubs tab is behind auth and cannot be opened
 * in a verification pass, which makes that non-negotiable.
 */
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { CalendarClock, Sparkles } from "lucide-react";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import {
  clubActivity,
  clubRoleLabel,
  isDirectoryHub,
  clubLocationLabel,
  nextSessionLabel,
  type ClubCardData,
} from "@/lib/club-directory";
import { tap, transitions } from "@/lib/motion";

type Props = {
  club: ClubCardData;
  now: Date;
  t: (key: string, values?: Record<string, string | number>) => string;
  /** Whether the club sells membership — FR-125's free/paid state on the card. */
  hasPaidPlans?: boolean;
};

function NextSessionLine({
  club,
  now,
  t,
}: {
  club: ClubCardData;
  now: Date;
  t: Props["t"];
}) {
  const label = nextSessionLabel(club.next_session?.start_at ?? null, now);
  if (!label) return null;
  const when =
    label.kind === "today"
      ? t("clubs.when.today", { time: label.time })
      : label.kind === "tomorrow"
        ? t("clubs.when.tomorrow", { time: label.time })
        : t("clubs.when.date", { date: label.date, time: label.time });
  return (
    <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
      <CalendarClock className="h-3 w-3 shrink-0" strokeWidth={2.2} />
      <span className="truncate">{t("clubs.nextSession", { when })}</span>
    </p>
  );
}

export function ClubCard({ club, now, t, hasPaidPlans = false }: Props) {
  const location = clubLocationLabel(club);
  const activity = clubActivity(club, now);
  const hub = isDirectoryHub(club);
  // The pill mirrors the detail page's CTA ladder so the card never promises
  // what the next screen will not honour: a request-only club says so here.
  // It is a span inside the card's one Link — the detail page owns the action.
  const cta = hub
    ? { label: t("clubs.card.joinFree"), cls: "border-emerald-core/45 bg-emerald-core/12 text-emerald-glow" }
    : club.join_policy === "request" && club.is_recruiting !== false
      ? { label: t("clubs.card.requestToJoin"), cls: "border-emerald-core/35 bg-card text-emerald-glow/90" }
      : { label: t("clubs.card.exploreClub"), cls: "border-gold/35 bg-gold/8 text-gold" };

  // FR-125: the card answers the join decision without a tap. Free/paid is
  // derived from the join policy + paid-plan flag the server projects — the
  // same ladder the detail page honours, so the pill never promises a door
  // the next screen will not open. Verification state is NOT claimed: the
  // schema has no verified column (research R8), so none is shown.
  const freePaid = hub
    ? { label: t("clubs.card.freeState"), cls: "border-emerald-core/45 bg-emerald-core/12 text-emerald-glow" }
    : hasPaidPlans
      ? { label: t("clubs.card.paidState"), cls: "border-gold/45 bg-gold/10 text-gold" }
      : { label: t("clubs.card.freeState"), cls: "border-emerald-core/45 bg-emerald-core/12 text-emerald-glow" };

  return (
    <motion.div whileTap={tap} transition={transitions.spring}>
    <Link
      to="/clubs/$clubId"
      params={{ clubId: club.id }}
      className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-card/80"
    >
      <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/25 bg-onyx">
        <ClubCrest club={club} size={40} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-display text-[15px] font-semibold text-pearl">{club.name}</p>
          {club.featured ? (
            <Sparkles className="h-3 w-3 shrink-0 text-gold" strokeWidth={2.4} aria-hidden />
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {/* A hub belongs to nobody, so it wears no role badge -- the owner saw
              "OWNER" on all 113 simply because he created the seed rows. And the
              label is the member-facing one, not the raw enum: the same person
              used to read as ADMIN here and Vice-captain in the member list. */}
          {hub ? (
            <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {t("clubs.publicHub")}
            </span>
          ) : null}
          {!hub && clubRoleLabel(club.role) ? (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
              {clubRoleLabel(club.role)}
            </span>
          ) : null}
          {club.sport?.name ? (
            <span className="rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
              {club.sport.name}
            </span>
          ) : null}
          {club.current_division ? (
            <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {club.current_division}
            </span>
          ) : null}
          {activity === "recruiting" ? (
            <span className="rounded-full border border-emerald-glow/35 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {t("clubs.recruiting")}
            </span>
          ) : null}
          {/* FR-125 free/paid state — declared here, once, beside the pills. */}
          <span
            className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] ${freePaid.cls}`}
          >
            {freePaid.label}
          </span>
        </div>

        <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-[0.2em] text-mist">
          <span className="text-gold/80">
            {t("clubs.count.members", { count: club.member_count ?? 0 })}
          </span>
          {location ? (
            <>
              <span className="mx-1.5 text-mist/40">·</span>
              {location}
            </>
          ) : null}
          {typeof club.reliability_pct === "number" ? (
            <>
              <span className="mx-1.5 text-mist/40">·</span>
              {t("clubs.reliability", { percent: club.reliability_pct })}
            </>
          ) : null}
        </p>

        <NextSessionLine club={club} now={now} t={t} />
      </div>

      <span
        className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.18em] ${cta.cls}`}
      >
        {cta.label}
      </span>
    </Link>
    </motion.div>
  );
}
