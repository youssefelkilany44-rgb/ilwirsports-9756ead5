/**
 * Membership entry points — presentation only.
 * All entries are flag-gated (`memberships`). Members never see upgrade nags
 * for their current tier; they see a "Manage" affordance instead.
 *
 * Variants:
 *   - "profile"   : premium card pinned near the top of /profile
 *   - "home"      : home-feed spotlight (free users only)
 *   - "chip"      : compact TopBar chip beside Barakah
 *   - "settings"  : a SettingsRow-shaped link for /settings
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Crown, ChevronRight } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useMembership } from "@/hooks/use-membership";
import { TIER_LABEL, TIER_VISUALS, type MembershipTier } from "@/lib/membership-perks";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

/**
 * Client-mount gate — the membership state (`useMembership`) resolves only
 * once auth has hydrated, so SSR/client markup can disagree and trigger
 * React 19's hydration-attribute mismatch warning. Returning the same
 * (null) output on SSR + first client render eliminates the diff.
 */
function useClientMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

function useMembershipEntryState() {
  const flag = useFeatureFlag("memberships");
  const { tier, status, periodEnd, isReady, isResolved, isError } = useMembership();
  const enabled = flag?.enabled !== false;
  // `tier: null` means the read is pending or failed. It is not proof that
  // this user is Free, so presentation stays neutral until the read resolves.
  const knownTier = isResolved && !isError && tier !== null;
  const isMember = knownTier && tier !== "free";
  return { enabled, isMember, tier, status, periodEnd, isReady, isResolved: knownTier, isError };
}

/**
 * D8-F2: membership status copy.
 *
 * `get_active_membership_tier` deliberately ranks a `cancelled` row that is
 * still inside its paid period (cancel-at-period-end), so a cancelled Elite row
 * legitimately outranks an active Pro row and the user keeps Elite access until
 * `period_end`. Entitlement is correct — but labelling that state "Active"
 * tells a user who has cancelled that they are still subscribed. Render the
 * honest end date instead.
 */
function membershipStatusLabel(
  t: (key: string, values?: Record<string, string | number>) => string,
  status: string | null,
  periodEnd: string | null,
): string {
  if (status !== "cancelled") return t("mem.status.active");
  if (!periodEnd) return t("mem.status.cancelled");
  const d = new Date(periodEnd);
  if (Number.isNaN(d.getTime())) return t("mem.status.cancelled");
  const fmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  return t("mem.status.ends", { date: fmt.format(d) });
}

function tierLabel(t: (key: string) => string, tier: string): string {
  return tier === "free" ? t("membership.tier.Free") : (TIER_LABEL[tier as MembershipTier] ?? tier);
}

/* -------------------------------------------------------------------------- */
/* Profile card — premium, obsidian/gold                                       */
/* -------------------------------------------------------------------------- */

export function MembershipProfileCard() {
  const { t } = useI18n();
  const { enabled, isMember, tier, status, periodEnd, isResolved } = useMembershipEntryState();
  if (!enabled || !isResolved || !tier) return null;

  if (isMember) {
    const visual = TIER_VISUALS[tier];
    return (
      <section className="mx-5 mt-4">
        <Link
          to="/membership/billing"
          className="group relative block overflow-hidden rounded-3xl border border-border bg-card p-5 shadow-elegant transition hover:border-gold/40"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{ background: visual.innerTint || undefined }}
          />
          <div className="relative flex items-center gap-3">
            <div
              className="grid h-12 w-12 place-items-center rounded-2xl"
              style={{ background: visual.frame }}
            >
              <Crown className="h-5 w-5 text-onyx" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                {t("mem.membership")}
              </p>
              <p className="font-display text-base font-bold text-pearl">
                {tierLabel(t, tier)} · {membershipStatusLabel(t, status, periodEnd)}
              </p>
              <p className="text-[11px] text-mist">{t("mem.managePlanBilling")}</p>
            </div>
            <span className="rounded-full border border-border bg-card/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-pearl">
              {t("mem.manage")}
              <ChevronRight className="ml-1 inline h-3 w-3" />
            </span>
          </div>
        </Link>
      </section>
    );
  }

  // Free tier — gold teaser
  return (
    <section className="mx-5 mt-4">
      <Link
        to="/membership"
        className="group relative block overflow-hidden rounded-3xl border border-gold/35 bg-gradient-to-br from-card via-card to-onyx p-5 shadow-gold-soft transition hover:border-gold/70 hover:glow-gold-md"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/15 blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
            <Crown className="h-6 w-6 text-onyx" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
              {t("mem.membership")}
            </p>
            <p className="font-display text-base font-bold text-pearl">
              {t("mem.freeTeaserTitle")}
            </p>
            <p className="text-[11px] text-mist">
              {t("mem.freeTeaserSub")}
            </p>
          </div>
          <span className="rounded-full bg-gradient-gold px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
            {t("gopro.cta")}
          </span>
        </div>
      </Link>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Home spotlight — FREE users only                                            */
/* -------------------------------------------------------------------------- */

export function MembershipHomeSpotlight() {
  const { t } = useI18n();
  const { enabled, isMember, isResolved, tier } = useMembershipEntryState();
  if (!enabled || !isResolved || !tier || isMember) return null;

  return (
    <Link
      to="/membership"
      className="mx-5 mt-6 block overflow-hidden rounded-3xl border border-gold/35 bg-card shadow-gold-soft transition hover:border-gold/60 hover:glow-gold-md"
    >
      <div className="flex items-center gap-3 p-5">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
          <Crown className="h-6 w-6 text-onyx" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
            {t("gopro.unlock")}
          </p>
          <p className="font-display text-base font-bold text-pearl line-clamp-1">
            {t("mem.spotlightTitle")}
          </p>
          <p className="text-[11px] text-mist line-clamp-1">
            {t("mem.freeTeaserSub")}
          </p>
        </div>
        <span className="rounded-full bg-gradient-gold px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
          {t("gopro.cta")}
        </span>
      </div>
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* TopBar chip                                                                 */
/* -------------------------------------------------------------------------- */

export function MembershipHeaderChip({ className }: { className?: string }) {
  const { t } = useI18n();
  const { enabled, isMember, tier, isResolved } = useMembershipEntryState();
  if (!enabled || !isResolved || !tier) return null;

  if (isMember) {
    const visual = TIER_VISUALS[tier as MembershipTier];
    return (
      <Link
        to="/membership/billing"
        aria-label={t("mem.headerAria", { tier: tierLabel(t, tier) })}
        className={cn(
          "tap-44 group flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold transition-colors hover:bg-gold/15",
          className,
        )}
      >
        <span
          aria-hidden
          className="grid h-4 w-4 place-items-center rounded-full"
          style={{ background: visual.frame }}
        >
          <Crown className="h-2.5 w-2.5 text-onyx" />
        </span>
        {tierLabel(t, tier)}
      </Link>
    );
  }

  return (
    <Link
      to="/membership"
      aria-label={t("gopro.aria")}
      className={cn(
        "tap-44 group flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold transition-colors hover:bg-gold/15",
        className,
      )}
    >
      <Crown className="h-3.5 w-3.5" />
      {t("gopro.cta")}
      <DiamondIcon className="h-3 w-3 opacity-90" />
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Settings row — link target switches by membership state                     */
/* -------------------------------------------------------------------------- */

export function useMembershipSettingsTarget() {
  const { enabled, isMember, isResolved } = useMembershipEntryState();
  return {
    enabled: enabled && isResolved,
    to: isMember ? ("/membership/billing" as const) : ("/membership" as const),
    labelKey: (isMember ? "mem.settings.manage" : "mem.membership") as string,
  };
}

/* -------------------------------------------------------------------------- */
/* Inline banner — slim, FREE users only. Pillar-aligned, never pushy.        */
/* -------------------------------------------------------------------------- */

export function MembershipInlineBanner({
  eyebrow,
  title,
  subtitle,
  cta,
  className,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  cta?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const eyebrowText = eyebrow ?? t("gopro.cta");
  const titleText = title ?? t("mem.spotlightTitle");
  const subtitleText = subtitle ?? t("mem.freeTeaserSub");
  const ctaText = cta ?? t("gopro.cta");
  const mounted = useClientMounted();
  const { enabled, isMember, isResolved, tier } = useMembershipEntryState();
  if (!mounted || !enabled || !isResolved || !tier || isMember) return null;
  return (
    <Link
      to="/membership"
      className={cn(
        "group relative block overflow-hidden rounded-2xl border border-gold/35 bg-card/70 px-4 py-3 transition hover:border-gold/60 hover:glow-gold-md",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gold/10 blur-2xl"
      />
      <div className="relative flex items-center gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-gold">
          <Crown className="h-4 w-4 text-onyx" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-gold">{eyebrowText}</p>
          {/* 2026-12-15: these truncated mid-word on a phone ("Elite u...",
              "Founder to..."). This card sells a paid tier, so it has to read
              as a sentence: allow two lines instead of one ellipsised line. */}
          <p className="line-clamp-2 font-display text-sm font-bold text-pearl">{titleText}</p>
          <p className="line-clamp-2 text-[11px] text-mist">{subtitleText}</p>
        </div>
        <span className="shrink-0 rounded-full bg-gradient-gold px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-onyx">
          {ctaText}
        </span>
      </div>
    </Link>
  );
}
