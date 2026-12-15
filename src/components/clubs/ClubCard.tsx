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
  // One action per card, and it says exactly what the detail page will do:
  // "Request to join" only where a request is the real door, "Join free" where
  // the door opens straight away, "Explore club" for everything else.
  const cta =
    club.join_policy === "request" && club.is_recruiting !== false
      ? { label: t("clubs.card.requestToJoin"), cls: "border-emerald-core/35 bg-card text-emerald-glow/90" }
      : club.join_policy === "open"
        ? { label: t("clubs.card.joinFree"), cls: "border-emerald-core/45 bg-emerald-core/12 text-emerald-glow" }
        : { label: t("clubs.card.exploreClub"), cls: "border-gold/35 bg-gold/8 text-gold" };

  // FR-125: the card answers the join decision without a tap. Free/paid comes
  // from the paid-plan flag the server projects — the same ladder the detail
  // page honours, so the pill never promises a door the next screen will not
  // open. Verification state is NOT claimed: the schema has no verified column.
  const freePaid = hasPaidPlans
    ? { label: t("clubs.card.paidState"), cls: "border-gold/45 bg-gold/10 text-gold" }
    : { label: t("clubs.card.freeState"), cls: "border-emerald-core/45 bg-emerald-core/12 text-emerald-glow" };

  return (
    <motion.div whileTap={tap} transition={transitions.spring}>
    <Link
      to="/clubs/$clubId"
      params={{ clubId: club.id }}
      className="group block px-4 py-3.5 transition-colors hover:bg-card/80"
    >
      {/* Two rows, never three columns. The action used to be a third flex
          child on the name's line, which at 390px drew EXPLORE CLUB on top of
          the badge stack and squeezed the name to "Kua...". Name and badges
          own the top row; the action owns the row underneath. */}
      <div className="flex items-start gap-3">
        <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-gold/25 bg-onyx">
          <ClubCrest club={club} size={40} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            {/* No `truncate`: a club cut to "Kua..." cannot be recognised in a
                list of clubs. Long names wrap to a second line instead. */}
            <p className="min-w-0 break-words font-display text-[15px] font-semibold leading-snug text-pearl">
              {club.name}
            </p>
            {club.featured ? (
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-gold" strokeWidth={2.4} aria-hidden />
            ) : null}
          </div>

          {/* Badges wrap onto their own lines with real spacing between them. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
            {clubRoleLabel(club.role) ? (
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

          {/* The count is never ellipsised either: "7 MEMBER..." is not a
              number. Wraps to a second line when the location is long. */}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
            <span className="text-gold">
              {t("clubs.count.members", { count: club.member_count ?? 0 })}
            </span>
            {location ? (
              <>
                <span aria-hidden className="text-mist">·</span>
                <span>{location}</span>
              </>
            ) : null}
            {typeof club.reliability_pct === "number" ? (
              <>
                <span aria-hidden className="text-mist">·</span>
                <span>{t("clubs.reliability", { percent: club.reliability_pct })}</span>
              </>
            ) : null}
          </p>

          <NextSessionLine club={club} now={now} t={t} />
        </div>
      </div>

      {/* Its own row, right-aligned, full tap height. */}
      <div className="mt-2.5 flex justify-end">
        <span
          className={`inline-flex min-h-9 items-center rounded-full border px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.18em] ${cta.cls}`}
        >
          {cta.label}
        </span>
      </div>
    </Link>
    </motion.div>
  );
}
