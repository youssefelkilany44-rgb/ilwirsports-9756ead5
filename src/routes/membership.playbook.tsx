/**
 * /membership/playbook — Your {Tier} Playbook hub.
 *
 * Short, data-driven checklist of "first moves" for the member's tier.
 * Step 1 (card reveal) is pre-completed on arrival for endowed progress.
 * Resumable via the global PlaybookPill. When ALL plays are done we
 * surface a tier-themed finale via CompletionScene.
 *
 * Additive. SSR/web-safe. Never blocks the app on failure.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import {
  CompletionScene,
  PremiumButton,
  type CompletionTone,
} from "@/components/ui/ilwir";
import { useMembership } from "@/hooks/use-membership";
import {
  PLAYBOOK,
  usePlaybookStore,
  playbookProgress,
  type PlayId,
} from "@/lib/playbook-store";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

export const Route = createFileRoute("/membership/playbook")({
  head: () => ({
    meta: [
      { title: "Your Playbook · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PlaybookPage,
});

const TONE: Record<Exclude<MembershipTier, "free">, CompletionTone> = {
  plus: "gold",
  pro: "mixed",
  elite: "gold",
};

const FINALE: Record<Exclude<MembershipTier, "free">, { eyebrow: string; title: string; subtitle: string }> = {
  plus: {
    eyebrow: "Playbook complete",
    title: "You're set, ILWIR+.",
    subtitle: "Now go play. Host a session, find your circle.",
  },
  pro: {
    eyebrow: "Playbook complete",
    title: "Pro mode: on.",
    subtitle: "The edge is yours. Time to lead the game.",
  },
  elite: {
    eyebrow: "Playbook complete",
    title: "Elite. Standard set.",
    subtitle: "Top of the table. Now show them how it's done.",
  },
};

function PlaybookPage() {
  const nav = useNavigate();
  const { tier: liveTier } = useMembership();
  const storeTier = usePlaybookStore((s) => s.tier);
  const start = usePlaybookStore((s) => s.start);
  const done = usePlaybookStore((s) => s.done);
  const completed = usePlaybookStore((s) => s.completed);
  const reset = usePlaybookStore((s) => s.reset);
  const [showFinale, setShowFinale] = useState(false);

  // If the user lands here without a started playbook but is on a paid
  // tier, kick one off so the hub is never empty.
  useEffect(() => {
    if (storeTier) return;
    if (liveTier === "free") return;
    start(liveTier as Exclude<MembershipTier, "free">);
  }, [storeTier, liveTier, start]);

  const tier = (storeTier ?? (liveTier !== "free" ? liveTier : null)) as
    | Exclude<MembershipTier, "free">
    | null;

  const plays = useMemo(() => (tier ? PLAYBOOK[tier] : []), [tier]);
  const progress = playbookProgress(tier, done);

  useEffect(() => {
    if (completed) setShowFinale(true);
  }, [completed]);

  // Micro-celebration when a step transitions to done (reactive across pages).
  useEffect(() => {
    const unsub = usePlaybookStore.subscribe((s, prev) => {
      if (s.lastMarked && s.lastMarked !== prev.lastMarked) {
        const play = s.tier ? PLAYBOOK[s.tier].find((p) => p.id === s.lastMarked!.id) : null;
        if (!play) return;
        try { haptic(12); } catch {}
        toast.success(`${play.title} ✓`, { duration: 2200 });
      }
    });
    return () => unsub();
  }, []);

  // Re-sync from storage on focus + route return.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onFocus = () => { try { usePlaybookStore.persist.rehydrate(); } catch {} };
    window.addEventListener("focus", onFocus);
    window.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  if (!tier) {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
        <h1 className="font-display text-2xl font-black text-pearl">No active playbook</h1>
        <p className="mt-2 text-sm text-mist">
          Activate a membership to unlock your Playbook.
        </p>
        <Link
          to="/membership"
          className="mt-6 rounded-full border border-gold/50 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-gold"
        >
          See plans
        </Link>
      </main>
    );
  }

  function handlePlay(id: PlayId, to: string) {
    if (id === "store.early") {
      try { window.sessionStorage.setItem("ilwir.drops.celebrate", "1"); } catch {}
    }
    nav({ to });
  }

  return (
    <main className="mx-auto max-w-xl px-5 pb-24 pt-8">
      <div className="mb-6">
        <p className="font-display text-[10px] font-black uppercase tracking-[0.28em] text-gold/80">
          Your {tier === "plus" ? "ILWIR+" : tier === "pro" ? "Pro" : "Elite"} Playbook
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-pearl">
          First moves.
        </h1>
        <p className="mt-1 text-sm text-mist">
          Short, sharp, on-brand. Tap each play to make it real.
        </p>
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-gold to-emerald-glow transition-all"
            style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }}
          />
        </div>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist">
          {progress.done}/{progress.total} complete
        </p>
      </div>

      <ul className="flex flex-col gap-2.5">
        {plays.map((p) => {
          const isDone = !!done[p.id];
          // Hide steps that aren't actually unlocked for this tier (safety):
          if (p.id === "store.early" && !hasPerk(tier, "store.earlyAccess48h")) return null;
          return (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3"
            >
              {isDone ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
              ) : (
                <Circle className="h-5 w-5 shrink-0 text-mist" />
              )}
              <div className="flex-1">
                <p className="font-display text-[14px] font-bold text-pearl">{p.title}</p>
                <p className="text-[12px] text-mist">{p.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => handlePlay(p.id, p.to)}
                className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/20"
              >
                {p.cta}
                <ArrowRight className="h-3 w-3" />
              </button>
            </li>
          );
        })}
      </ul>

      {!completed && (
        <div className="mt-6 flex items-center justify-between rounded-2xl border border-gold/15 bg-gradient-to-b from-gold/[0.05] to-transparent px-4 py-3">
          <p className="text-[12px] text-mist">
            <Sparkles className="mr-1 inline h-3.5 w-3.5 text-gold" />
            Resume any time from the floating Playbook pill.
          </p>
        </div>
      )}

      {showFinale && (
        <CompletionScene
          open
          tone={TONE[tier]}
          eyebrow={FINALE[tier].eyebrow}
          title={FINALE[tier].title}
          subtitle={FINALE[tier].subtitle}
          icon={Sparkles}
        >
          <div className="flex flex-col gap-2.5">
            <PremiumButton variant="gold" className="w-full" onClick={() => { setShowFinale(false); nav({ to: "/membership/overview" }); }}>
              See everything you unlocked
            </PremiumButton>
            <PremiumButton variant="primary" className="w-full" onClick={() => { setShowFinale(false); reset(); nav({ to: "/sessions" }); }}>
              Find a session
            </PremiumButton>
            <PremiumButton variant="outline" className="w-full" onClick={() => { setShowFinale(false); reset(); nav({ to: "/" }); }}>
              Back to home
            </PremiumButton>
          </div>
        </CompletionScene>
      )}
    </main>
  );
}
