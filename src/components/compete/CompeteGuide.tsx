/**
 * "Who runs these competitions" — the one question /compete never answered.
 *
 * How a season works is already covered by <LeagueSeasonExplainer />, and the
 * three formats by the hub tiles. What was missing is authorship: the create
 * controls were simply *hidden* from anyone without the organizer capability,
 * so a member looking at a page full of leagues had no way to learn who makes
 * them or how to become one of those people. The only mention lived inside a
 * "coming soon" card much further down the page.
 *
 * Both claims here are drawn from the code that enforces them:
 *  - who may create: loadCanOrganize() in src/lib/organizer-capability.ts —
 *    admin, profiles.can_organize, or owning at least one club. That module
 *    is now also the gate on createLeague/createTournament, so this copy
 *    describes the rule the server actually enforces on every path.
 *  - review before public: listCompetitionsPendingReview / decideCompetitionReview
 */
import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";

export function CompeteGuide({ canOrganize }: { canOrganize: boolean }) {
  if (canOrganize) return null;

  return (
    <section
      aria-label="Who runs these competitions"
      className="mb-6 flex items-start gap-3 rounded-2xl border border-border/60 bg-card/40 px-4 py-3.5"
    >
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
      <div className="min-w-0">
        <p className="text-[12px] font-bold text-pearl">Who runs these competitions</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-mist/80">
          ILWIR runs the official leagues and tournaments. Beyond those, only verified organizers
          and club owners can create their own — and every community competition is reviewed by
          ILWIR before it appears here.
        </p>
        <Link
          to="/become-organizer"
          className="mt-2.5 inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-semibold text-gold transition hover:bg-gold/20"
        >
          Apply to become an organizer
        </Link>
      </div>
    </section>
  );
}
