/**
 * /membership/playbook — Your {Tier} Playbook hub.
 *
 * Tap behavior (additive, instant):
 *  - `mark(id)` runs FIRST so the green tick + micro-celebration land
 *    immediately on tap, even before navigation/sheet.
 *  - Share opens the export sheet inline (no second tap, no disabled state).
 *  - Other plays navigate to their destination after the tick.
 *
 * SSR/web-safe. Reduced-motion-safe (Sonner toast + static check).
 */
import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { BackButton } from "@/components/navigation/BackButton";
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { APP_ORIGIN } from "@/lib/routes";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { PremiumButton, type CompletionTone } from "@/components/ui/ilwir";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import { useAuthReady } from "@/hooks/use-user-id";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPlayerQuickProfile } from "@/lib/player-identity.functions";
import { PlayerCardExportSheet } from "@/components/identity/PlayerCardExportSheet";
import { PLAYBOOK, usePlaybookStore, type PlayId } from "@/lib/playbook-store";
import { useFeatureFlag } from "@/lib/feature-flags";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/membership/playbook")({
  head: () => ({
    meta: [{ title: "Your Playbook · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: PlaybookPage,
});

const TONE: Record<Exclude<MembershipTier, "free">, CompletionTone> = {
  plus: "gold",
  pro: "mixed",
  elite: "gold",
};

const FINALE: Record<
  Exclude<MembershipTier, "free">,
  { eyebrow: string; title: string; subtitle: string; overview: { title: string; desc: string }[] }
> = {
  plus: {
    eyebrow: "Playbook complete",
    title: "Your full ILWIR+.",
    subtitle: "Here's everything that's live on your account. Use it.",
    overview: [
      {
        title: "Gold player card",
        desc: "Your card now wears the Gold finish. Open it from your profile and share it anywhere.",
      },
      {
        title: "48h early drops",
        desc: "New Store drops show up on your account 48 hours before everyone else.",
      },
      {
        title: "Unlimited hosting",
        desc: "Host as many sessions as you want.",
      },
      {
        title: "Full session history",
        desc: "Every session you join or host stays in your timeline forever.",
      },
      {
        title: "Advanced weather & ETA",
        desc: "Every session card shows precise weather + travel time before you commit.",
      },
    ],
  },
  pro: {
    eyebrow: "Playbook complete",
    title: "Your full ILWIR Pro.",
    subtitle: "Here's everything that's live on your account. Use it.",
    overview: [
      {
        title: "Holographic Pro card",
        desc: "Your card wears the Holo finish. Open it from your profile and share it anywhere.",
      },
      {
        title: "5% off in the Store",
        desc: "Your member price is auto-applied at checkout on every item — no code needed.",
      },
      {
        title: "Free XP Boost",
        desc: "Your free XP Boost — earn double XP for 24 hours, once a month.",
      },
      {
        title: "Advanced AI insights",
        desc: "Deeper breakdowns of your game on your Profile and after each session.",
      },
      {
        title: "10% off platform fees",
        desc: "Lower fees on bookings.",
      },
    ],
  },
  elite: {
    eyebrow: "Playbook complete",
    title: "Your full ILWIR Elite.",
    subtitle: "Here's everything that's live on your account. Use it.",
    overview: [
      {
        title: "Elite Crown card",
        desc: "Your card wears the Crown finish + Elite ring. Open it from your profile and share it anywhere.",
      },
      {
        title: "10% off + free shipping",
        desc: "Your member price + free shipping is auto-applied at checkout in the Store.",
      },
      {
        title: "Free XP Boost",
        desc: "Your free XP Boost — earn double XP for 7 days, once a month.",
      },
      {
        title: "72h early drops",
        desc: "First in line for every Store drop.",
      },
      {
        title: "Free shipping on every order",
        desc: "No minimum, no code. Elite ships free every time, applied automatically at checkout.",
      },
    ],
  },
};

function PlaybookPage() {
  const { t: translate } = useI18n();
  const nav = useNavigate();
  const { tier: liveTier, membershipId, isResolved, isError } = useMembership();
  const storeTier = usePlaybookStore((s) => s.tier);
  const start = usePlaybookStore((s) => s.start);
  const done = usePlaybookStore((s) => s.done);
  const completed = usePlaybookStore((s) => s.completed);
  const mark = usePlaybookStore((s) => s.mark);
  const reset = usePlaybookStore((s) => s.reset);
  const sync = usePlaybookStore((s) => s.sync);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [showFinale, setShowFinale] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [celebrateId, setCelebrateId] = useState<PlayId | null>(null);
  const { reduced } = useMotionPreference();

  const { user } = useAuthReady();
  const fetchQuick = useServerFn(getPlayerQuickProfile);
  const profile = useQuery({
    queryKey: ["playbook-self-profile", user?.id ?? null],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: () => fetchQuick({ data: { userId: user!.id } }),
  });
  const handle = profile.data?.username ?? null;
  const displayName = profile.data?.display_name ?? profile.data?.username ?? "Player";

  useEffect(() => {
    if (isError || !isResolved || !liveTier) return;
    const hasPersisted = sync();
    if (storeTier || hasPersisted) return;
    if (liveTier === "free") return;
    start(liveTier as Exclude<MembershipTier, "free">, membershipId);
  }, [isResolved, isError, storeTier, liveTier, membershipId, start, sync, pathname]);

  useEffect(() => {
    sync();
    if (typeof window === "undefined") return;
    const onFocus = () => sync();
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sync, pathname]);

  const tier = (
    isResolved && !isError && liveTier && liveTier !== "free" ? (storeTier ?? liveTier) : null
  ) as Exclude<MembershipTier, "free"> | null;

  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const plays = useMemo(() => (tier ? PLAYBOOK[tier].filter((p) => earlyAccessPromoEnabled || p.id !== "store.early") : []), [tier, earlyAccessPromoEnabled]);
  const progress = { total: plays.length, done: plays.filter((p) => Boolean(done[p.id])).length };
  const visibleCompleted = earlyAccessPromoEnabled ? completed : progress.total > 0 && progress.done === progress.total;

  useEffect(() => {
    if (visibleCompleted) {
      // Tiny delay so the final tick celebration is visible before the
      // finale modal mounts.
      const t = setTimeout(() => setShowFinale(true), 650);
      return () => clearTimeout(t);
    }
  }, [visibleCompleted]);

  useEffect(() => {
    if (!celebrateId) return;
    const t = setTimeout(() => setCelebrateId(null), 1100);
    return () => clearTimeout(t);
  }, [celebrateId]);

  if (isError || !isResolved) {
    return (
      <main
        role="status"
        className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center"
      >
        <h1 className="font-display text-2xl font-black text-pearl">
          {translate("membership.statusUnavailable")}
        </h1>
        <p className="mt-2 text-sm text-mist">{translate("membership.statusBeforePlaybook")}</p>
      </main>
    );
  }

  if (!tier) {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
        <h1 className="font-display text-2xl font-black text-pearl">No active playbook</h1>
        <p className="mt-2 text-sm text-mist">Activate a membership to unlock your Playbook.</p>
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
    // STEP 1 — instant tick + celebration (always runs, idempotent in store)
    const wasNew = mark(id);
    if (wasNew) {
      setCelebrateId(id);
    }

    // STEP 2 — perform the play's action
    if (id === "card.share") {
      setShareOpen(true);
      if (user?.id) {
        return;
      } else if (typeof window !== "undefined") {
        try {
          navigator.clipboard?.writeText(APP_ORIGIN);
          toast.success("Link copied — share it anywhere");
        } catch {}
      }
      return;
    }
    if (id === "store.early") {
      try {
        window.sessionStorage.setItem("ilwir.drops.celebrate", "1");
      } catch {}
    }
    // Small delay so users see the tick fire before navigation
    setTimeout(
      () =>
        nav({
          to,
          search: true,
          params: true,
        }),
      wasNew ? 280 : 0,
    );
  }

  return (
    <main className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/membership" label="Memberships" />
        <p className="font-display text-base font-bold text-pearl">Playbook</p>
      </header>

      <div className="mx-auto max-w-xl px-5 pb-24 pt-6">
      <div className="mb-6">
        <p className="font-display text-[10px] font-black uppercase tracking-[0.28em] text-gold">
          Your {tier === "plus" ? "ILWIR+" : tier === "pro" ? "Pro" : "Elite"} Playbook
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-pearl">First moves.</h1>
        <p className="mt-1 text-sm text-mist">
          Tap each play — your tick turns green the moment you do.
        </p>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full border border-border bg-secondary">
          <div
            className="h-full rounded-full bg-gradient-to-r from-gold to-emerald-core transition-all duration-500"
            style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist">
          {progress.done}/{progress.total} complete
        </p>
      </div>

      <ul className="flex flex-col gap-2.5">
        {plays.map((p) => {
          const isDone = !!done[p.id];
          if (p.id === "store.early" && !hasPerk(tier, "store.earlyAccess48h")) return null;
          return (
            <li
              key={p.id}
              className="relative flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-[var(--shadow-1)]"
            >
              <div className="relative h-5 w-5 shrink-0">
                <AnimatePresence mode="popLayout">
                  {isDone ? (
                    <motion.span
                      key="done"
                      initial={reduced ? false : { scale: 0.5, opacity: 0, rotate: -20 }}
                      animate={
                        reduced
                          ? { scale: 1, opacity: 1, rotate: 0 }
                          : { scale: 1, opacity: 1, rotate: 0 }
                      }
                      transition={
                        reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 18 }
                      }
                      className="absolute inset-0"
                    >
                      <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="todo"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0"
                    >
                      <Circle className="h-5 w-5 text-mist" />
                    </motion.span>
                  )}
                </AnimatePresence>
                {celebrateId === p.id && !reduced && <Confetti />}
              </div>
              <div className="flex-1">
                <p className="font-display text-[14px] font-bold text-pearl">{p.title}</p>
                <p className="text-[12px] text-mist">{p.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => handlePlay(p.id, p.to)}
                className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold transition active:scale-95 hover:bg-gold/20"
              >
                {p.cta}
                <ArrowRight className="h-3 w-3" />
              </button>
            </li>
          );
        })}
      </ul>

      {!visibleCompleted && (
        <div className="mt-6 flex items-center justify-between rounded-2xl border border-gold/15 bg-gradient-to-b from-gold/[0.05] to-transparent px-4 py-3">
          <p className="text-[12px] text-mist">
            <DiamondIcon className="mr-1 inline h-3.5 w-3.5 text-gold" />
            Resume any time from the floating Playbook pill.
          </p>
        </div>
      )}

      {user?.id && (
        <PlayerCardExportSheet
          open={shareOpen}
          onOpenChange={setShareOpen}
          userId={user.id}
          handle={handle ?? "player"}
          displayName={displayName}
        />
      )}

      {showFinale && (
        <section
          aria-live="polite"
          data-testid="playbook-inline-finale"
          className="mt-6 rounded-3xl border border-gold/35 bg-card p-5 text-center shadow-[var(--shadow-2)]"
        >
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-gold/35 bg-gold/15 text-gold">
            <DiamondIcon className="h-6 w-6" />
          </div>
          <p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
            {FINALE[tier].eyebrow}
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-pearl">
            {FINALE[tier].title}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-mist">
            {FINALE[tier].subtitle}
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <ul className="flex flex-col gap-2 text-left">
              {FINALE[tier].overview.map((o) => (
                <li
                  key={o.title}
                  className="rounded-2xl border border-border bg-secondary/40 px-3.5 py-2.5"
                >
                  <p className="font-display text-[13px] font-bold text-pearl">{o.title}</p>
                  <p className="mt-0.5 text-[12px] leading-snug text-mist">{o.desc}</p>
                </li>
              ))}
            </ul>
            <PremiumButton
              variant="gold"
              className="w-full"
              onClick={() => {
                setShowFinale(false);
                nav({ to: "/membership/overview" });
              }}
            >
              See the full overview
            </PremiumButton>
            <PremiumButton
              variant="primary"
              className="w-full"
              onClick={() => {
                setShowFinale(false);
                reset();
                nav({ to: "/sessions" });
              }}
            >
              Find a session
            </PremiumButton>
            <div className="grid grid-cols-2 gap-2">
              <PremiumButton
                variant="outline"
                className="w-full"
                onClick={() => setShowFinale(false)}
              >
                Review checklist
              </PremiumButton>
              <PremiumButton
                variant="outline"
                className="w-full"
                onClick={() => {
                  setShowFinale(false);
                  reset();
                  nav({ to: "/" });
                }}
              >
                Back to home
              </PremiumButton>
            </div>
          </div>
        </section>
      )}
      </div>
    </main>
  );
}

/** Tiny one-shot confetti — six particles burst from the tick. Reduced-motion
 *  users get no particles (framer-motion respects prefers-reduced-motion). */
function Confetti() {
  const particles = Array.from({ length: 6 });
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {particles.map((_, i) => {
        const angle = (i / particles.length) * Math.PI * 2;
        const dx = Math.cos(angle) * 18;
        const dy = Math.sin(angle) * 18;
        const colors = ["#FACC15", "#10B981", "#F472B6", "#60A5FA"];
        return (
          <motion.span
            key={i}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: dx, y: dy, opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ background: colors[i % colors.length] }}
          />
        );
      })}
    </span>
  );
}
