/**
 * "How Compete works" — the orientation strip at the top of /compete.
 *
 * Compete offers three different competition shapes and two different kinds of
 * organizer, and none of that was stated anywhere. Worse, the create controls
 * were simply *hidden* from anyone without the organizer capability, so the
 * most common question — "who is supposed to be making these?" — had no answer
 * on the page at all.
 *
 * Every claim here is drawn from the code that enforces it:
 *  - who may create: loadCanOrganize() in src/lib/organizer.functions.ts
 *    (admin · profiles.can_organize · owns at least one club)
 *  - review before public: listCompetitionsPendingReview / decideCompetitionReview
 *  - result trust: confirmFlexResult() rejects self_confirm_forbidden, so the
 *    opponent is the one who confirms.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ShieldCheck } from "lucide-react";

const STEPS = [
  {
    n: "01",
    title: "Join a season",
    body: "Pick a ladder division or a tournament bracket. ILWIR runs the official ones — entry is free unless a season shows a fee.",
  },
  {
    n: "02",
    title: "Play and report",
    body: "Agree a time and venue with your opponent, play, then report the score. Your opponent confirms it — you cannot confirm your own result.",
  },
  {
    n: "03",
    title: "Climb",
    body: "Every confirmed match moves your rating and your ILWIR Honours. Standings update on their own; nobody scores you by hand.",
  },
];

const FORMATS = [
  {
    icon: "🎾",
    name: "Flex Ladder",
    line: "1v1 or 2v2. You propose matches and play on your own schedule.",
  },
  {
    icon: "⚽",
    name: "Team Leagues",
    line: "Squads, fixtures and a division table. Opening next season.",
  },
  {
    icon: "🏆",
    name: "Tournaments",
    line: "Knockout brackets with live scoring, finished in a day.",
  },
];

export function CompeteGuide({ canOrganize }: { canOrganize: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="How Compete works"
      className="mb-6 overflow-hidden rounded-3xl border border-border/60 bg-card/40"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="compete-guide-body"
        className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
      >
        <ShieldCheck className="size-4 shrink-0 text-emerald-glow" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[13px] font-bold text-pearl">
            New here? How Compete works
          </span>
          <span className="block text-[11px] text-mist/70">
            Three formats, one rating, every result confirmed by your opponent.
          </span>
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-mist/60 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>

      {open && (
        <div id="compete-guide-body" className="border-t border-border/50 px-5 pb-5 pt-4">
          <ol className="space-y-3.5">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-0.5 font-display text-[11px] font-black tabular-nums text-emerald-glow/70"
                >
                  {s.n}
                </span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-bold text-pearl">{s.title}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist/80">
                    {s.body}
                  </span>
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-5 border-t border-border/50 pt-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-mist/60">
              The three formats
            </p>
            <ul className="mt-2.5 space-y-2">
              {FORMATS.map((f) => (
                <li key={f.name} className="flex gap-2.5 text-[11.5px] leading-relaxed">
                  <span aria-hidden className="shrink-0">
                    {f.icon}
                  </span>
                  <span className="min-w-0 text-mist/80">
                    <span className="font-bold text-pearl">{f.name}</span> — {f.line}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-5 rounded-2xl border border-gold/25 bg-gold/[0.06] p-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-gold">
              Who creates competitions
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-mist/85">
              ILWIR runs the official leagues and tournaments. Beyond that, only{" "}
              <span className="font-semibold text-pearl">verified organizers</span> and{" "}
              <span className="font-semibold text-pearl">club owners</span> can create their own —
              and every community competition is reviewed by ILWIR before it appears publicly.
            </p>
            {canOrganize ? (
              <p className="mt-2 text-[11px] font-semibold text-emerald-glow">
                You can create competitions. Use the buttons above.
              </p>
            ) : (
              <Link
                to="/become-organizer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5 text-[11px] font-semibold text-gold transition hover:bg-gold/20"
              >
                Apply to become an organizer
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
