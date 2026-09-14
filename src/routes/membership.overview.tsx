/**
 * /membership/overview — "Your full ILWIR {Tier}" guide.
 *
 * Data-driven from PERK_MIN_TIER + a per-perk guidance map. Lists every
 * perk the member's tier unlocks with a one-line "how to use it" and a
 * quick link where it makes sense. Revisitable from the membership page.
 *
 * Additive, SSR/web-safe. Free tier → safe empty state.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BackButton } from "@/components/navigation/BackButton";
import { ArrowRight, Crown, RefreshCw, Zap } from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import { useI18n } from "@/lib/i18n";
import {
  hasPerk,
  isPerkUnbuilt,
  TIER_LABEL,
  type MembershipTier,
  type PerkKey,
} from "@/lib/membership-perks";
import { PremiumButton } from "@/components/ui/ilwir";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/membership/overview")({
  head: () => ({
    meta: [
      { title: "Your ILWIR membership · Overview" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OverviewPage,
});

type Guidance = { label: string; how: string; to?: string };

const GUIDE: Partial<Record<PerkKey, Guidance>> = {
  "host.unlimited": {
    label: "Unlimited hosting",
    how: "Create as many sessions as you want — no cap.",
    to: "/sessions",
  },
  "host.featured": {
    label: "Featured sessions",
    how: "Your sessions show the Featured badge automatically.",
  },
  "host.spotlight7d": {
    label: "7-day spotlight",
    how: "Each new session you publish gets a 7-day boost on Discover.",
  },
  "host.proTools": {
    label: "Pro host tools",
    how: "Roster, attendance, and templates — built in to Host.",
  },
  "host.topOfSessions": {
    label: "Top of Sessions",
    how: "Your sessions ride the top of the list.",
  },
  "host.topOfHome": {
    label: "Top of Home",
    how: "Your sessions sit on top of Home — first thing players see.",
  },
  "history.full": {
    label: "Full history",
    how: "Keep every session, forever — no 30-day cutoff.",
    to: "/profile",
  },
  "weather.advanced": {
    label: "Advanced weather & ETA",
    how: "Smarter forecast + travel time on every match.",
  },
  "missions.membersOnly": {
    label: "Members-only missions",
    how: "Extra missions that only members can complete.",
  },
  "streak.freezes2": {
    label: "Streak freezes ×2",
    how: "Miss a day, keep your streak — twice per cycle.",
  },
  "voices.all": {
    label: "All coach voices",
    how: "Pick any voice for session cues and reminders.",
  },
  "store.earlyAccess48h": {
    label: "Drops 48h early",
    how: "Shop the next drop two days before everyone.",
    to: "/store",
  },
  "store.earlyAccess72h": {
    label: "Drops 72h early",
    how: "First in line — three full days early.",
    to: "/store",
  },
  "store.discount5": {
    label: "5% off the Locker",
    how: "Auto-applied at checkout — no codes.",
    to: "/store",
  },
  "store.discount10": {
    label: "10% off the Locker",
    how: "Auto-applied at checkout — no codes.",
    to: "/store",
  },
  "store.freeShipping": {
    label: "Free shipping",
    how: "Shipping's on us, every order.",
    to: "/store",
  },
  "badge.gold": {
    label: "Gold Player Card",
    how: "Gold finish on your card across the app.",
    to: "/profile",
  },
  "badge.eliteRing": {
    label: "Elite ring",
    how: "Animated ring around your name — Elite only.",
    to: "/profile",
  },
  "ai.advancedInsights": {
    label: "Advanced AI insights",
    how: "Deeper post-session analysis on your game.",
  },
  "clubs.three": {
    label: "Run up to 3 communities",
    how: "Lead three groups instead of one.",
    to: "/clubs",
  },
  "clubs.unlimited": {
    label: "Unlimited communities",
    how: "Run as many groups as you want.",
    to: "/clubs",
  },
  "clubs.featured": {
    label: "Featured communities",
    how: "Your communities surface higher in Discover.",
  },
  "fees.discount10": { label: "10% off platform fees", how: "Auto-applied on host payouts." },
  "fees.discount25": { label: "25% off platform fees", how: "Top-tier rate, auto-applied." },
  "fees.prioritySlot": {
    label: "Priority match slot",
    how: "Reserved capacity when sessions fill fast.",
  },
  "support.priority": {
    label: "Priority support",
    how: "Your tickets jump the queue.",
    to: "/settings/support/contact",
  },
  "themes.custom": {
    label: "Custom themes",
    how: "Personalize your card and profile look.",
    to: "/settings",
  },
  "boost.24hMonthly": {
    label: "Free 24h XP Boost",
    how: "Earn double XP for 24 hours — one free boost every month.",
    to: "/profile",
  },
  "boost.7dMonthly": {
    label: "Free 7-day XP Boost",
    how: "Earn double XP for a full week — one free boost every month.",
    to: "/profile",
  },
  vip: {
    label: "Concierge VIP support",
    how: "Direct line for anything you need.",
    to: "/settings/support/contact",
  },
};

const ALL_PERKS: PerkKey[] = Object.keys(GUIDE) as PerkKey[];

const TIER_ICON = { plus: DiamondIcon, pro: Zap, elite: Crown } as const;

function OverviewPage() {
  const { t: translate } = useI18n();
  const queryClient = useQueryClient();
  const { tier, isResolved, isError } = useMembership();

  if (isError || !isResolved || !tier) {
    return (
      <main
        role="status"
        className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center"
      >
        <h1 className="font-display text-2xl font-black text-pearl">
          {translate("membership.statusUnavailable")}
        </h1>
        <p className="mt-2 text-sm text-mist">{translate("membership.statusBeforeOverview")}</p>
        {/* The copy says "try again" — give the member the control that does it. */}
        <button
          type="button"
          onClick={() => void queryClient.invalidateQueries({ queryKey: ["membership"] })}
          className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold transition hover:bg-gold/20"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {translate("common.tryAgain")}
        </button>
      </main>
    );
  }

  const t = tier;

  if (t === "free") {
    return (
      <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
        <h1 className="font-display text-2xl font-black text-pearl">No active membership</h1>
        <p className="mt-2 text-sm text-mist">Pick a plan to unlock your overview.</p>
        <Link
          to="/membership"
          className="mt-6 rounded-full border border-gold/50 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-gold"
        >
          See plans
        </Link>
      </main>
    );
  }

  const Icon = TIER_ICON[t as "plus" | "pro" | "elite"] ?? DiamondIcon;
  const unlocked = ALL_PERKS.filter((k) => hasPerk(t, k)).map((k) => ({
    key: k,
    // A perk listed in UNBUILT_PERKS has no real entry point yet. It must be
    // shown as "Coming soon" and must NOT offer an "Open" link, or this page
    // advertises a benefit the product cannot deliver.
    ...(GUIDE[k] as Guidance),
    unbuilt: isPerkUnbuilt(k),
  }));

  return (
    <main className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/membership" label="Memberships" />
        <p className="font-display text-base font-bold text-pearl">Your membership</p>
      </header>

      <div className="mx-auto max-w-xl px-5 pb-24 pt-6">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gold/15 text-gold">
          <Icon className="h-6 w-6" />
        </span>
        <div>
          <p className="font-display text-[10px] font-black uppercase tracking-[0.28em] text-gold/80">
            Your full {TIER_LABEL[t]}
          </p>
          <h1 className="font-display text-2xl font-black text-pearl">Everything you unlocked.</h1>
          <p className="text-[12px] text-mist">One line on each — and where to use it.</p>
        </div>
      </div>

      {/*
        Barakah Fund hero removed 2026-09-06. It claimed "10% of your fees fund
        free sessions for others" with a "live giving counter" - there was no
        fund, no counter and no payout, and the perk sat in UNBUILT_PERKS while
        this headline made the claim unconditionally. Replaced with the Elite
        store benefits that are real and gated today.
      */}
      {t === "elite" ? (
        <section
          aria-label="Elite store benefits"
          className="mb-5 overflow-hidden rounded-3xl border border-gold/40 bg-gradient-to-br from-gold/15 via-gold/5 to-emerald-glow/10 p-5"
        >
          <p className="font-display text-[10px] font-black uppercase tracking-[0.3em] text-gold">
            I lead &amp; earn it &middot; The Locker
          </p>
          <h2 className="mt-1 font-display text-xl font-black text-pearl">
            Free shipping, 10% off, every drop 72 hours early.
          </h2>
          <p className="mt-1 text-[12px] text-mist">
            Applied automatically at checkout &mdash; no code to remember, on every order.
          </p>
        </section>
      ) : null}

      <ul className="flex flex-col gap-2.5">
        {unlocked.map((g) => (
          <li key={g.key} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold">
                <DiamondIcon className="h-3.5 w-3.5" />
              </span>
              <div className="flex-1">
                <p className="font-display text-[14px] font-bold text-pearl">
                  {g.label}
                  {g.unbuilt ? (
                    <span className="ml-2 rounded-full border border-amber-300/40 bg-amber-300/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                      Coming soon
                    </span>
                  ) : null}
                </p>
                <p className="text-[12px] text-mist">{g.how}</p>
              </div>
              {g.unbuilt ? (
                <span
                  data-testid="perk-coming-soon"
                  className="rounded-full border border-mist/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
                >
                  Coming soon
                </span>
              ) : g.to ? (
                <Link
                  to={g.to as any}
                  className="flex items-center gap-1 rounded-full border border-gold/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/10"
                >
                  Open <ArrowRight className="h-3 w-3" />
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-8">
        <PremiumButton
          variant="gold"
          className="w-full"
          onClick={() => {
            window.location.href = "/sessions";
          }}
        >
          Host or join a session
        </PremiumButton>
        <p className="mt-3 text-center text-[10px] uppercase tracking-[0.24em] text-mist">
          You can revisit this from Membership any time.
        </p>
      </div>
      </div>
    </main>
  );
}
