/**
 * TournamentOnboardingSheet — one-shot premium primer shown the first time a
 * user lands on a tournament page. Reduced-motion friendly, gated by
 * localStorage so it never reappears.
 */
import { useEffect, useState } from "react";
import { Trophy, Users, Swords, Medal } from "lucide-react";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";

const LS_KEY = "ilwir:onboarding:tournament:v1";

export function TournamentOnboardingSheet() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!localStorage.getItem(LS_KEY)) setOpen(true);
    } catch {
      /* ignore */
    }
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(LS_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  }

  return (
    <PremiumSheet
      open={open}
      onClose={dismiss}
      tone="gold"
      eyebrow="Tournament pass"
      title="How tournaments work"
    >
      <div className="space-y-3">
        <Row icon={<Users className="size-4" />} title="Register your team">
          Captain a team, lock your roster, and claim your seed before the
          bracket is drawn.
        </Row>
        <Row icon={<Swords className="size-4" />} title="Earn your matches">
          Every round is a chance to climb. Friends, club mates and rivals
          see your run live.
        </Row>
        <Row icon={<Medal className="size-4" />} title="Lift the trophy">
          MVPs, finalists and champions are added to the Honours Board for
          the season.
        </Row>
        <button
          onClick={dismiss}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-active-gold)] bg-gradient-gold/10 py-3 text-sm font-semibold text-pearl glow-gold-md"
        >
          <Trophy className="size-4" />
          Begin
        </button>
      </div>
    </PremiumSheet>
  );
}

function Row({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-xl border border-border bg-card/60 p-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-gold/15 text-gold">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-sm font-semibold text-pearl">{title}</div>
        <p className="text-xs text-mist">{children}</p>
      </div>
    </div>
  );
}
