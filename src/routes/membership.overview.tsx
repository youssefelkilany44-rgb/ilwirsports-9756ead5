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
import {
  Award,
  Clock,
  CloudSun,
  Compass,
  Crown,
  Flame,
  Headphones,
  Mic,
  Palette,
  RefreshCw,
  Shield,
  ShoppingBag,
  Sparkles,
  Tag,
  Trophy,
  Truck,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useI18n } from "@/lib/i18n";
import {
  hasPerk,
  TIER_LABEL,
  type MembershipTier,
  type PerkKey,
} from "@/lib/membership-perks";
import { PerkAvailability } from "@/components/membership/PerkAvailability";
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

type Guidance = { labelKey: string; howKey: string; to?: string };

const GUIDE: Partial<Record<PerkKey, Guidance>> = {
  "host.unlimited": {
    labelKey: "membership.perk.hostUnlimited",
    howKey: "membership.ov.hostUnlimited.how",
    to: "/sessions",
  },
  "host.featured": {
    labelKey: "membership.perk.hostFeatured",
    howKey: "membership.ov.hostFeatured.how",
    to: "/sessions",
  },
  "host.spotlight7d": {
    labelKey: "membership.perk.hostSpotlight7d",
    howKey: "membership.ov.hostSpotlight7d.how",
    to: "/sessions/new",
  },
  "host.proTools": {
    labelKey: "membership.perk.hostProTools",
    howKey: "membership.ov.hostProTools.how",
    to: "/sessions",
  },
  "host.topOfSessions": {
    labelKey: "membership.perk.hostTopSessions",
    howKey: "membership.ov.hostTopSessions.how",
  },
  "host.topOfHome": {
    labelKey: "membership.perk.hostTopHome",
    howKey: "membership.ov.hostTopHome.how",
  },
  "history.full": {
    labelKey: "membership.perk.historyFull",
    howKey: "membership.ov.historyFull.how",
    to: "/profile",
  },
  "weather.advanced": {
    labelKey: "membership.perk.weatherAdvanced",
    howKey: "membership.ov.weatherAdvanced.how",
    to: "/sessions",
  },
  "missions.membersOnly": {
    labelKey: "membership.perk.missionsMembersOnly",
    howKey: "membership.ov.missionsMembersOnly.how",
    to: "/profile",
  },
  "streak.freezes2": {
    labelKey: "membership.perk.streakFreezes2",
    howKey: "membership.ov.streakFreezes2.how",
    to: "/profile",
  },
  "voices.all": {
    labelKey: "membership.perk.voicesAll",
    howKey: "membership.ov.voicesAll.how",
    to: "/settings",
  },
  "store.earlyAccess48h": {
    labelKey: "membership.perk.storeEarly48",
    howKey: "membership.ov.storeEarly48.how",
    to: "/store",
  },
  "store.earlyAccess72h": {
    labelKey: "membership.perk.storeEarly72",
    howKey: "membership.ov.storeEarly72.how",
    to: "/store",
  },
  "store.discount5": {
    labelKey: "membership.perk.storeDiscount5",
    howKey: "membership.ov.storeDiscount5.how",
    to: "/store",
  },
  "store.discount10": {
    labelKey: "membership.perk.storeDiscount10",
    howKey: "membership.ov.storeDiscount10.how",
    to: "/store",
  },
  "store.freeShipping": {
    labelKey: "membership.perk.storeFreeShipping",
    howKey: "membership.ov.storeFreeShipping.how",
    to: "/store",
  },
  "badge.gold": {
    labelKey: "membership.perk.badgeGold",
    howKey: "membership.ov.badgeGold.how",
    to: "/profile",
  },
  "badge.eliteRing": {
    labelKey: "membership.perk.badgeEliteRing",
    howKey: "membership.ov.badgeEliteRing.how",
    to: "/profile",
  },
  "ai.advancedInsights": {
    labelKey: "membership.perk.aiAdvanced",
    howKey: "membership.ov.aiAdvanced.how",
  },
  "clubs.three": {
    labelKey: "membership.perk.clubsThree",
    howKey: "membership.ov.clubsThree.how",
    to: "/clubs",
  },
  "clubs.unlimited": {
    labelKey: "membership.perk.clubsUnlimited",
    howKey: "membership.ov.clubsUnlimited.how",
    to: "/clubs",
  },
  "clubs.featured": {
    labelKey: "membership.perk.clubsFeatured",
    howKey: "membership.ov.clubsFeatured.how",
  },
  "fees.discount10": { labelKey: "membership.perk.feesDiscount10", howKey: "membership.ov.feesDiscount10.how", },
  "fees.discount25": { labelKey: "membership.perk.feesDiscount25", howKey: "membership.ov.feesDiscount25.how", },
  "fees.prioritySlot": {
    labelKey: "membership.perk.feesPrioritySlot",
    howKey: "membership.ov.feesPrioritySlot.how",
  },
  "support.priority": {
    labelKey: "membership.perk.supportPriority",
    howKey: "membership.ov.supportPriority.how",
    to: "/settings/support/contact",
  },
  "themes.custom": {
    labelKey: "membership.perk.themesCustom",
    howKey: "membership.ov.themesCustom.how",
    to: "/settings",
  },
  "boost.24hMonthly": {
    labelKey: "membership.perk.boost24h",
    howKey: "membership.ov.boost24h.how",
    to: "/profile",
  },
  "boost.7dMonthly": {
    labelKey: "membership.perk.boost7d",
    howKey: "membership.ov.boost7d.how",
    to: "/profile",
  },
  vip: {
    labelKey: "membership.perk.vip",
    howKey: "membership.ov.vip.how",
    to: "/settings/support/contact",
  },
};

const ALL_PERKS: PerkKey[] = Object.keys(GUIDE) as PerkKey[];

const TIER_ICON = { plus: DiamondIcon, pro: Zap, elite: Crown } as const;

function OverviewPage() {
  const { t: translate } = useI18n();
  const queryClient = useQueryClient();
  const { tier, isResolved, isError } = useMembership();
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;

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
        <h1 className="font-display text-2xl font-black text-pearl">{translate("membership.ov.noActive")}</h1>
        <p className="mt-2 text-sm text-mist">{translate("membership.ov.pickPlan")}</p>
        <Link
          to="/membership"
          className="mt-6 rounded-full border border-gold/50 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-gold"
        >
          {translate("membership.ov.seePlans")}
        </Link>
      </main>
    );
  }

  const Icon = TIER_ICON[t as "plus" | "pro" | "elite"] ?? DiamondIcon;
  // A perk listed in UNBUILT_PERKS is rendered by PerkAvailability as "Coming soon" with no "Open" link, so this page
  // never advertises a benefit the product cannot deliver (021 T049).
  const unlocked = ALL_PERKS.filter((k) => (earlyAccessPromoEnabled || !k.startsWith("store.earlyAccess")) && hasPerk(t, k)).map((k) => ({
    key: k,
    ...(GUIDE[k] as Guidance),
  }));

  const PERK_ICON: Partial<Record<PerkKey, LucideIcon>> = {
    "host.unlimited": Compass,
    "host.featured": Sparkles,
    "host.spotlight7d": Flame,
    "host.proTools": Shield,
    "host.topOfSessions": Trophy,
    "host.topOfHome": Crown,
    "history.full": Clock,
    "weather.advanced": CloudSun,
    "missions.membersOnly": Award,
    "streak.freezes2": Flame,
    "voices.all": Mic,
    "store.earlyAccess48h": ShoppingBag,
    "store.earlyAccess72h": ShoppingBag,
    "store.discount5": Tag,
    "store.discount10": Tag,
    "store.freeShipping": Truck,
    "badge.gold": Award,
    "badge.eliteRing": Crown,
    "clubs.three": Users,
    "clubs.unlimited": Users,
    "clubs.featured": Sparkles,
    "support.priority": Headphones,
    "themes.custom": Palette,
    "boost.24hMonthly": Zap,
    "boost.7dMonthly": Zap,
  };

  const perkGroup = (key: PerkKey): "hosting" | "progress" | "store" => {
    if (key.startsWith("host.") || key.startsWith("clubs.") || key.startsWith("leagues.") || key.startsWith("team.")) {
      return "hosting";
    }
    if (key.startsWith("store.") || key.startsWith("badge.") || key.startsWith("themes.") || key.startsWith("fees.") || key === "vip" || key.startsWith("support.")) {
      return "store";
    }
    return "progress";
  };

  const allSections: { id: "hosting" | "progress" | "store"; title: string; items: typeof unlocked }[] = [
    { id: "hosting", title: "Hosting & Visibility", items: unlocked.filter((g) => perkGroup(g.key) === "hosting") },
    { id: "progress", title: "Matchday & Progress", items: unlocked.filter((g) => perkGroup(g.key) === "progress") },
    { id: "store", title: "Store & Identity", items: unlocked.filter((g) => perkGroup(g.key) === "store") },
  ];
  const sections = allSections.filter((sec) => sec.items.length > 0);

  return (
    <main className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/membership" label="Memberships" />
        <p className="font-display text-base font-bold text-pearl">Your membership</p>
      </header>

      <div className="mx-auto max-w-xl px-5 pb-32 pt-6">
      <div className="mb-6 flex items-center gap-3 rounded-3xl border border-border bg-card p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-gold/30 bg-gold/15 text-gold">
          <Icon className="h-6 w-6" />
        </span>
        <div>
          <p className="font-display text-[10px] font-black uppercase tracking-[0.28em] text-gold">
            Your full {TIER_LABEL[t]}
          </p>
          <h1 className="font-display text-2xl font-black text-foreground">Everything you unlocked.</h1>
          <p className="text-[12px] text-muted-foreground">One line on each — and where to use it.</p>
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
          style={{ background: "var(--surface-card-gold)" }}
          className="mb-5 overflow-hidden rounded-3xl border border-gold/40 p-5"
        >
          <p className="font-display text-[10px] font-black uppercase tracking-[0.3em] text-gold">
            I lead &amp; earn it &middot; The Locker
          </p>
          <h2 className="mt-1 font-display text-xl font-black text-foreground">
            Free shipping, 10% off, every drop 72 hours early.
          </h2>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Applied automatically at checkout &mdash; no code to remember, on every order.
          </p>
        </section>
      ) : null}

      <div className="space-y-6">
        {sections.map((section) => (
          <section key={section.id} aria-label={section.title}>
            <h2 className="mb-2.5 px-1 text-[11px] font-bold uppercase tracking-[0.24em] text-muted-foreground">
              {section.title}
            </h2>
            <ul className="flex flex-col gap-2.5">
              {section.items.map((g) => {
                const PerkIcon = PERK_ICON[g.key] ?? Sparkles;
                return (
                  <li
                    key={g.key}
                    className="rounded-2xl border border-border bg-card px-4 py-3 transition-colors hover:border-gold/40"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gradient-to-br from-gold/15 to-transparent text-gold">
                        <PerkIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-[14px] font-bold text-foreground">{translate(g.labelKey)}</p>
                        <p className="text-[12px] text-muted-foreground">{translate(g.howKey)}</p>
                      </div>
                      <PerkAvailability perk={g.key} to={g.to as string | undefined} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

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
