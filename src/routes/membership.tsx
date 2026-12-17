/**
 * MEM-3 — /membership: premium upgrade page (conversion-optimized).
 *
 * Tier-page psychology: value stacking, "everything in X, plus" inheritance,
 * anchoring (Free row), risk reversal, identity CTAs. All features data-driven
 * from PERK_MATRIX (membership-perks.ts) — same source as /membership/overview.
 */
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { captureMembershipAttempt, dismissMembershipAttempt, membershipAttemptCurrent, requestMembershipCheckout, readMembershipAttempt, persistMembershipAttempt, retireMembershipCreationAttempt, sameMembershipAttempt, type MembershipAttempt } from "@/lib/membership-checkout-client";
import { motion, AnimatePresence } from "framer-motion";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyEndedMembership } from "@/lib/membership-lifecycle.functions";
import { startTrial } from "@/lib/referral.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { toast } from "sonner";
import { Crown, Zap, Award, Check, ChevronRight, ShieldCheck, Heart } from "lucide-react";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useMembership } from "@/hooks/use-membership";
import { useAuthReady } from "@/hooks/use-user-id";
import { useRealtimePaymentMethods, railAllowed } from "@/lib/use-realtime-payment-methods";
import { startMembershipCheckout } from "@/lib/membership-billing.functions";
import { membershipPaymentPresentation,membershipPaymentLabel,membershipPlanButtonLabel } from "@/lib/membership-checkout-presentation";
import {
  MEMBERSHIP_PRICING,
  TIER_LABEL,
  hasPerk,
  isPerkUnbuilt,
  type MembershipTier,
  type PerkKey,
} from "@/lib/membership-perks";
import { TiltCard } from "@/components/membership/TiltCard";
import { PerkComingSoonBadge } from "@/components/membership/PerkAvailability";
import { SecureCheckoutHandoff } from "@/components/membership/SecureCheckoutHandoff";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { parseMembershipSwitchAsk } from "@/lib/membership-switch-ask";
import { AvatarTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { TIER_THEME } from "@/lib/tier-theme";
import { BackButton } from "@/components/navigation/BackButton";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/membership")({
  head: () => ({
    meta: [
      { title: "Choose your level — ILWIR Membership" },
      {
        name: "description",
        content:
          "ILWIR+, Pro and Elite. Identity, hosting power and giving. Worship features always free.",
      },
      { property: "og:title", content: "Choose your level — ILWIR" },
      {
        property: "og:description",
        content: "Belong, compete, lead & give. Cancel anytime — no lock-in.",
      },
    ],
  }),
  component: MembershipPage,
});

type PaidTier = "plus" | "pro" | "elite";
type Cycle = "monthly" | "yearly";

// ============================================================================
// PERK CATALOG — drives BOTH the per-card "plus:" lists AND the compare table.
// Labels mirror /membership/overview GUIDE so every line is verifiable.
// ============================================================================
type PerkRow = { key: PerkKey; labelKey: string };

const PERK_CATALOG: PerkRow[] = [
  { key: "host.unlimited", labelKey: "membership.perk.hostUnlimited" },
  { key: "host.featured", labelKey: "membership.perk.hostFeatured" },
  { key: "host.proTools", labelKey: "membership.perk.hostProTools" },
  { key: "host.spotlight7d", labelKey: "membership.perk.hostSpotlight7d" },
  { key: "history.full", labelKey: "membership.perk.historyFull" },
  { key: "weather.advanced", labelKey: "membership.perk.weatherAdvanced" },
  { key: "missions.membersOnly", labelKey: "membership.perk.missionsMembersOnly" },
  { key: "streak.freezes2", labelKey: "membership.perk.streakFreezes2" },
  { key: "voices.all", labelKey: "membership.perk.voicesAll" },
  { key: "badge.gold", labelKey: "membership.perk.badgeGold" },
  { key: "store.earlyAccess48h", labelKey: "membership.perk.storeEarly48" },
  { key: "host.topOfSessions", labelKey: "membership.perk.hostTopSessions" },
  { key: "clubs.three", labelKey: "membership.perk.clubsThree" },
  { key: "clubs.featured", labelKey: "membership.perk.clubsFeatured" },
  { key: "ai.advancedInsights", labelKey: "membership.perk.aiAdvanced" },
  { key: "store.discount5", labelKey: "membership.perk.storeDiscount5" },
  { key: "fees.discount10", labelKey: "membership.perk.feesDiscount10" },
  { key: "support.priority", labelKey: "membership.perk.supportPriority" },
  { key: "themes.custom", labelKey: "membership.perk.themesCustom" },
  { key: "boost.24hMonthly", labelKey: "membership.perk.boost24h" },
  { key: "host.topOfHome", labelKey: "membership.perk.hostTopHome" },
  { key: "clubs.unlimited", labelKey: "membership.perk.clubsUnlimited" },
  { key: "badge.eliteRing", labelKey: "membership.perk.badgeEliteRing" },
  { key: "store.earlyAccess72h", labelKey: "membership.perk.storeEarly72" },
  { key: "store.discount10", labelKey: "membership.perk.storeDiscount10" },
  { key: "store.freeShipping", labelKey: "membership.perk.storeFreeShipping" },
  { key: "fees.discount25", labelKey: "membership.perk.feesDiscount25" },
  { key: "fees.prioritySlot", labelKey: "membership.perk.feesPrioritySlot" },
  { key: "boost.7dMonthly", labelKey: "membership.perk.boost7d" },
  { key: "vip", labelKey: "membership.perk.vip" },
  // League perks (Step 19)
  { key: "fees.leagueDiscount10", labelKey: "membership.perk.leagueDiscount10" },
  { key: "leagues.coachTools", labelKey: "membership.perk.leagueCoachTools" },
  { key: "leagues.advancedStandings", labelKey: "membership.perk.leagueAdvanced" },
  { key: "fees.leagueDiscount25", labelKey: "membership.perk.leagueDiscount25" },
  { key: "team.featuredBadge", labelKey: "membership.perk.teamFeaturedBadge" },
  { key: "entry.prioritySlot", labelKey: "membership.perk.entryPrioritySlot" },
];

/** Perks unlocked AT this tier but not the one below — the "plus:" deltas. */
function deltaPerksFor(tier: MembershipTier, earlyAccessPromoEnabled = true): PerkRow[] {
  const lower: Record<MembershipTier, MembershipTier> = {
    free: "free",
    plus: "free",
    pro: "plus",
    elite: "pro",
  };
  const below = lower[tier];
  return PERK_CATALOG.filter((p) => (earlyAccessPromoEnabled || !p.key.startsWith("store.earlyAccess")) && hasPerk(tier, p.key) && !hasPerk(below, p.key));
}

const TIER_DETAILS: Record<
  PaidTier,
  {
    label: string;
    Icon: typeof DiamondIcon;
    monthly: number;
    yearly: number;
    glow: string;
    border: string;
    accent: string;
    identity: string;
    cta: string;
    inheritFrom: string;
    reframe: (monthly: number) => string;
    popular?: boolean;
  }
> = {
  plus: {
    label: "ILWIR+",
    Icon: DiamondIcon,
    monthly: MEMBERSHIP_PRICING.plus.monthly,
    yearly: MEMBERSHIP_PRICING.plus.yearly,
    glow: "shadow-[0_0_60px_-15px_oklch(0.78_0.17_156/0.35)]",
    border: "from-emerald-400/60 via-emerald-500/20 to-emerald-400/60",
    accent: "text-emerald-300",
    identity: "membership.tier.plus.identity",
    cta: "membership.tier.plus.cta",
    inheritFrom: "membership.tier.free",
    reframe: () => "membership.tier.plus.reframe",
  },
  pro: {
    label: "Pro",
    Icon: Zap,
    monthly: MEMBERSHIP_PRICING.pro.monthly,
    yearly: MEMBERSHIP_PRICING.pro.yearly,
    glow: "shadow-[0_0_80px_-12px_oklch(0.78_0.17_156/0.55)]",
    border: "from-amber-300/70 via-emerald-400/30 to-amber-300/70",
    accent: "text-amber-200",
    identity: "membership.tier.pro.identity",
    cta: "membership.tier.pro.cta",
    inheritFrom: "ILWIR+",
    reframe: () => "membership.tier.pro.reframe",
    popular: true,
  },
  elite: {
    label: "Elite",
    Icon: Crown,
    monthly: MEMBERSHIP_PRICING.elite.monthly,
    yearly: MEMBERSHIP_PRICING.elite.yearly,
    glow: "shadow-[0_0_100px_-10px_oklch(0.92_0.16_84/0.6)]",
    border: "from-amber-200 via-amber-400 to-amber-200",
    accent: "text-amber-100",
    identity: "membership.tier.elite.identity",
    cta: "membership.tier.elite.cta",
    inheritFrom: "Pro",
    reframe: () => "membership.tier.elite.reframe",
  },
};

function CountUp({ value }: { value: number }) {
  return (
    <AnimatePresence mode="popLayout">
      <motion.span
        key={value}
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -12, opacity: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="inline-block tabular-nums"
      >
        {value}
      </motion.span>
    </AnimatePresence>
  );
}

function MembershipPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { actorRevision, authConfirmed } = useAuth();
  return pathname === "/membership" ? <MembershipLanding key={actorRevision + ":" + authConfirmed} /> : <Outlet />;
}

function MembershipLanding() {
  const { t } = useI18n();
  const flag = useFeatureFlag("memberships");
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const paymentMethods = useRealtimePaymentMethods("memberships");
  const { tier: currentTier, isResolved, isError, isTrial, trialUsed } = useMembership();
  const membershipKnown = isResolved && currentTier !== null;
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<{ tier: PaidTier; cycle: Cycle } | null>(null);
  // D-157: a failed checkout shows a friendly panel + Retry instead of leaking
  // the raw provider/config error and leaving the overlay up.
  const [checkoutError, setCheckoutError] = useState<MembershipAttempt | null>(null);
  const [checkoutErrorMessage, setCheckoutErrorMessage] = useState<string | null>(null);
  const attemptRef = useRef<MembershipAttempt | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const [recoveryUnavailable, setRecoveryUnavailable] = useState(false);
  const lifecycle = useRef({active:false, generation:0});
  function restoreCheckoutRecovery() {
    const now=authBoot.getState();
    if (!lifecycle.current.active || activeRequest.current || !now.authConfirmed) return;
    if (!now.user) { setRecoveryUnavailable(false); return; }
    try {
      const retained=readMembershipAttempt(window.sessionStorage,now.user.id,now.actorRevision);
      if (retained && !membershipAttemptCurrent(retained,now)) throw Error("membership_checkout_scope_changed");
      if (attemptRef.current && (!retained || !sameMembershipAttempt(attemptRef.current,retained)))
        throw Error("membership_checkout_recovery_conflict");
      attemptRef.current=retained;
      setCheckoutError(retained); setBusy(null); setHandoff(null); setRecoveryUnavailable(false);
    } catch { setRecoveryUnavailable(true); }
  }
  useLayoutEffect(() => {
    lifecycle.current={active:true,generation:lifecycle.current.generation+1};
    restoreCheckoutRecovery();
    return () => {
      lifecycle.current={active:false,generation:lifecycle.current.generation+1};
      const pending=activeRequest.current; activeRequest.current=null; pending?.abort();
    };
  }, []);
  // D-176: the lower-tier "Manage" CTA starts a paid downgrade AND cancels the
  // live subscription — it must be confirmed first.
  // D-176: the lower-tier "Manage" CTA starts a paid downgrade AND cancels the
  // live subscription — it must be confirmed first. The target carries tier and
  // cycle so a null attempt capture cannot turn this into a silent no-op on the
  // path that cancels a live plan.
  const [confirmDowngrade, setConfirmDowngrade] = useState<{ tier: PaidTier; cycle: Cycle; attempt: MembershipAttempt | null } | null>(null);
  // PATCH-29b: a member on an active trial who presses a paid plan is not
  // upgrading later, they are starting billing today and ending the trial.
  // Say that once, before anything leaves the site. The target carries the
  // tier and cycle itself, so a null capture (invalid actor revision) can
  // never turn the press into a dead click: the dialog still opens and the
  // checkout still runs with the cycle the person actually chose.
  const [confirmTrial, setConfirmTrial] = useState<{ tier: PaidTier; cycle: Cycle; attempt: MembershipAttempt | null } | null>(null);
  // A member who already holds a subscription is switching, not starting. The
  // server names the sibling that has to be replaced; this dialog asks before
  // anything is cancelled or charged.
  const [confirmSwitch, setConfirmSwitch] = useState<{ siblingTier: PaidTier; tier: PaidTier; cycle: Cycle; attempt: MembershipAttempt | null } | null>(null);
  const switchConfirmed = useRef(false);
  const checkoutFn = useServerFn(startMembershipCheckout);
  const { user } = useAuthReady();
  const navigate = useNavigate();
  const trialFn = useServerFn(startTrial);
  const [trialBusy, setTrialBusy] = useState(false);
  async function startFreeTrial() {
    if (!user) {
      navigate({ to: "/login" as any, search: { redirect: "/membership" } as any });
      return;
    }
    setTrialBusy(true);
    try {
      const r = (await trialFn()) as { ok: boolean; reason?: string };
      if (r.ok) {
        toast.success(t("membership.toast.trialLive"));
        window.location.reload();
      } else if (r.reason === "trial_used") {
        toast.error(t("membership.toast.trialUsed"));
      } else if (r.reason === "already_member") {
        toast.error(t("membership.toast.alreadyMember"));
      } else {
        toast.error(t("membership.toast.trialFailed"));
      }
    } catch {
      toast.error(t("membership.toast.trialFailed"));
    } finally {
      setTrialBusy(false);
    }
  }
  const endedFn = useServerFn(getMyEndedMembership);
  const endedQ = useQuery({
    queryKey: ["my-ended-membership", user?.id ?? null],
    queryFn: () => endedFn(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });
  const ended = endedQ.data ?? null;

  // Self profile — used to render the crisp avatar in the "you as this tier"
  // previews (same source as the Player Card avatar, NOT raw OAuth metadata).
  const selfProfileQ = useQuery({
    queryKey: ["self-profile-for-membership-preview", user?.id ?? null],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data } = await supabase
        .from("profiles")
        .select("display_name, username, avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      return data ?? null;
    },
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
  });
  const selfProfile = selfProfileQ.data;
  const previewAvatarUrl =
    selfProfile?.avatar_url ?? (user?.user_metadata as any)?.avatar_url ?? null;
  const previewName =
    selfProfile?.display_name ??
    selfProfile?.username ??
    (user?.user_metadata as any)?.username ??
    (user?.user_metadata as any)?.full_name ??
    user?.email?.split("@")[0] ??
    "You";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const h = window.location.hash.replace("#", "");
    if (h)
      document.getElementById(`tier-${h}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const TIER_RANK: Record<MembershipTier, number> = { free: 0, plus: 1, pro: 2, elite: 3 };

  const deltas = useMemo(
    () => ({
      plus: deltaPerksFor("plus", earlyAccessPromoEnabled).slice(0, 5),
      pro: deltaPerksFor("pro", earlyAccessPromoEnabled).slice(0, 8),
      elite: deltaPerksFor("elite", earlyAccessPromoEnabled).slice(0, 8),
    }),
    [earlyAccessPromoEnabled],
  );

  async function subscribe(tier: PaidTier, requestedCycle: Cycle = cycle, retry = false, selection?: MembershipAttempt, confirmSwitch = false) {
    if (!lifecycle.current.active || activeRequest.current || !hitpayAvailable || recoveryUnavailable) return;
    const current = authBoot.getState();
    if (!current.authConfirmed) return;
    if (!current.user && current.session === null && !retry && !selection) {
      navigate({to: "/login" as any, search: {redirect: "/membership#tier-" + tier} as any});
      return;
    }
    // Do not silently replace a pending attempt with a different plan, cycle,
    // actor or intent. The server owns durable reconciliation across reloads.
    let retained: MembershipAttempt | null;
    try {
      if (!current.user) return;
      retained=readMembershipAttempt(window.sessionStorage,current.user.id,current.actorRevision);
      if (attemptRef.current && (!retained || !sameMembershipAttempt(attemptRef.current,retained)))
        throw Error("membership_checkout_recovery_conflict");
      if (retained && !membershipAttemptCurrent(retained,current)) throw Error("membership_checkout_scope_changed");
      // R180: a persisted attempt is a hint, not a verdict. This used to stop here and
      // render the error panel without asking anyone, so a member whose intent owned
      // nothing could never get past a stale sessionStorage entry - two taps in a row
      // produced two sentences and zero requests. Ask the server instead: its claim is
      // the only thing that knows whether a checkout is genuinely open, and it now
      // recovers or retires an intent that owns nothing. The identity checks above still
      // stop a different plan, cycle or actor being swapped in silently.
      if (retained) attemptRef.current = retained;
    } catch { setRecoveryUnavailable(true); return; }
    // R180: build the attempt from what was asked for, never from the persisted intent id.
    // Pinning an old intentId made verifiedMembershipReply reject any answer that named a
    // different intent, which is exactly what recovery produces. The server owns which
    // intent a tap lands on; the client only owns who is asking and for which plan.
    const attempt=selection ?? captureMembershipAttempt(current,tier,requestedCycle);
    if (!attempt || attempt.tier !== tier || attempt.cycle !== requestedCycle ||
        !membershipAttemptCurrent(attempt,current)) return;
    // Persist the original pair BEFORE dispatch, even if the reply is lost.
    try { persistMembershipAttempt(window.sessionStorage,attempt); }
    catch { setRecoveryUnavailable(true); return; }
    const controller = new AbortController();
    const generation=lifecycle.current.generation;
    const scope = () => lifecycle.current.active && lifecycle.current.generation===generation && activeRequest.current === controller &&
      membershipAttemptCurrent(attempt, authBoot.getState(), controller.signal);
    activeRequest.current = controller;
    attemptRef.current = attempt;
    setBusy(tier + "-" + requestedCycle);
    setCheckoutError(null);
    setCheckoutErrorMessage(null);
    setHandoff({tier, cycle: requestedCycle});
    let redirecting = false;
    switchConfirmed.current = confirmSwitch;
    try {
      const reply = await requestMembershipCheckout({
        attempt, current: () => authBoot.getState(), signal: controller.signal,
        read: (data, transport) => checkoutFn({data: switchConfirmed.current ? {...data, confirm_switch: true} : data, ...transport}),
        remember: verified => {
          if (!scope()) throw Error("membership_checkout_scope_changed");
          persistMembershipAttempt(window.sessionStorage,verified);
          attemptRef.current=verified;
        },
        wait: () => new Promise(resolve => setTimeout(resolve, 3000)),
      });
      if (!scope()) return;
      // Last synchronous epoch check immediately before navigation. No delay
      // after validation and no provider URL logged to the console.
      retireMembershipCreationAttempt(window.sessionStorage,reply.attempt);
      if (!scope()) return;
      window.location.href = reply.url;
      redirecting = true;
    } catch (err) {
      if (!scope()) return;
      setHandoff(null);
      const rawMsg = err instanceof Error ? err.message : "";
      console.error("[membership] checkout failed", rawMsg);
      // A plan switch is a decision the server asks for, not a failure. Show the
      // sibling plan and the target, and let the person say yes: on confirm the
      // server cancels the sibling at period end and the checkout continues.
      const switchTier = parseMembershipSwitchAsk(rawMsg);
      if (switchTier) {
        const pending = attemptRef.current ?? attempt;
        if (!pending.intentId) {
          try { dismissMembershipAttempt(window.sessionStorage, pending); } catch { /* ignore */ }
          attemptRef.current = null;
        }
        setHandoff(null);
        setBusy(null);
        setCheckoutError(null);
        setCheckoutErrorMessage(null);
        setConfirmSwitch({
          siblingTier: switchTier,
          tier,
          cycle: requestedCycle,
          attempt: selection ?? pending,
        });
        return;
      }
      const switchPending = /^switch_pending:(plus|pro|elite)$/.exec(rawMsg);
      const friendly =
        // R180: a request that never reached the server is the only case that may say
        // "temporarily unavailable", and it says exactly that instead of a generic code.
        /failed to fetch|load failed|networkerror|network request failed|fetch failed|network ?error/i.test(rawMsg)
          ? t("membership.checkoutUnavailable")
          : /sandbox_test_actor_required|membership_sandbox_actor_restricted/.test(rawMsg)
          ? t("membership.err.sandboxRestricted")
          : /already_subscribed/.test(rawMsg)
            ? "You already have an active subscription on this plan. Open Billing to manage or switch plans."
            : /subscription_reconciliation_required|historical_subscription_reconciliation|historical_intent_reconciliation|pending_outcome_reconciliation|membership_checkout_requires_reconciliation/.test(rawMsg)
              ? "An earlier checkout on this account has not finished, so a new one cannot start yet. Nothing has been charged. Open Billing and close anything that is still open there, then start again."
              : /price_changed/.test(rawMsg)
                ? t("membership.err.priceUpdated")
                : /cancellation_pending/.test(rawMsg)
                  ? "Your previous plan cancellation is still finishing. Please wait a moment and check Billing."
                  : /rail_not_allowed|hitpay_not_configured/.test(rawMsg)
                    ? t("membership.err.checkoutUnavailable")
                    // PATCH-24: a trial member pressing "Become ILWIR+" is
                    // refused with switch_required, because the resolver will not
                    // start a second subscription over an active trial. The app
                    // used to answer that with "payments are temporarily
                    // unavailable", which is false: payments work, this account
                    // state needs a plan switch. Say the true thing and send them
                    // to Billing.
                    : switchPending
                      ? `Your ${TIER_LABEL[switchPending[1] as PaidTier]} plan is cancelled and stays active until the end of the period you paid for. You can start ${TIER_LABEL[tier]} after that. Nothing was charged today.`
                      : /membership_payment_link_pending/.test(rawMsg)
                        ? t("membership.err.paymentLinkPending")
                        : /membership_checkout_can_retry/.test(rawMsg)
                          ? t("membership.err.checkoutCanRetry")
                          : /membership_provider_lookup_inconclusive/.test(rawMsg)
                            ? t("membership.err.providerLookupHold")
                            : /membership_checkout_pending/.test(rawMsg)
                              ? t("membership.err.checkoutPending")
                              : null;
      const retained=attemptRef.current ?? attempt;
      if (!retained.intentId) {
        // R162: Nothing was created server-side or at HitPay — call dismissMembershipAttempt
        // (not retireMembershipCreationAttempt, which throws when !intentId) so sessionStorage
        // is cleanly cleared and never deadlocks the user.
        try { dismissMembershipAttempt(window.sessionStorage, retained); } catch (dismissErr) { console.warn("[membership] dismiss pre-intent attempt failed", dismissErr); }
        attemptRef.current = null;
      } else {
        try { persistMembershipAttempt(window.sessionStorage,retained); } catch { setRecoveryUnavailable(true); }
      }
      // PATCH-24: never answer an unrecognised server code with a generic
      // sentence. If the server gave a reason, the person sees the code, and the
      // log keeps the whole thing so the next unknown code is diagnosable from
      // the error log instead of a screen recording. Anything that reaches the
      // client as a code deserves a branch here, and the branch belongs next to
      // the copy it renders.
      const message =
        friendly ??
        (rawMsg
          ? `Something went wrong starting checkout. Nothing was charged. Reference: ${rawMsg.slice(0, 120)}`
          : null);
      setCheckoutErrorMessage(message);
      setCheckoutError(retained);
    } finally {
      // 2026-12-17: the handoff overlay exists only while this attempt is in
      // flight, so it must come down on EVERY exit. It used to be cleared inside
      // the catch AFTER the scope guard, so when the scope was lost mid-request
      // (auth epoch change, abort, teardown) the function returned with the
      // handoff still set: the member saw "Opening secure checkout..." and then
      // nothing at all - no error, no retry, no way back. Clearing here covers
      // the reply, the throw, and the early returns on the success path too.
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        if (!redirecting) {
          setHandoff(null);
          setBusy(null);
        }
      }
    }
  }

  // Memberships are HitPay-only (owner rule A2). If the rail is off or not
  // ready, say so instead of starting a checkout that cannot succeed.
  const hitpayAvailable = railAllowed(paymentMethods, "memberships", "hitpay");
  const paymentChecking = paymentMethods.isLoading || paymentMethods.isRefreshing;
  const paymentPresentation = membershipPaymentPresentation({available:hitpayAvailable,checking:paymentChecking,paused:paymentMethods.isPaused,error:paymentMethods.isError});
  const paymentStatus = paymentPresentation==="ready" ? "" : membershipPaymentLabel[paymentPresentation];

  if (!flag.enabled) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-6 bg-background text-foreground">
        <div className="max-w-md text-center space-y-4">
          <div
            aria-hidden
            className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-gold/30 bg-gold/10 shadow-gold-soft"
          >
            <Crown className="h-8 w-8 text-gold" strokeWidth={1.8} />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Membership · Coming soon</h1>
          <p className="text-muted-foreground">
            {flag.message ?? t("membership.page.comingSoon")}
          </p>
          <Link to="/" className="inline-flex items-center gap-1 text-primary hover:underline">
            Back to home <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-gradient-to-b from-background via-background to-black text-foreground"
      style={{ paddingTop: "max(env(safe-area-inset-top), 0px)" }}
    >
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/profile" />
        <p className="font-display text-sm font-bold text-pearl">Membership</p>
      </div>
      {paymentPresentation!=="ready" && (
        <section role="status" data-testid="membership-payment-status" className="mx-auto mt-4 max-w-3xl px-6 text-sm text-amber-200">
          <p className="font-semibold">{paymentStatus}</p>
          <p className="mt-1 text-muted-foreground">{paymentPresentation==="paused"?"New paid subscriptions are temporarily paused. Your existing membership access is not changed by this checkout pause.":paymentPresentation==="checking"?t("membership.page.checkingAvailability"):"Could not verify payment availability. Check the status before starting a new subscription."}</p>
          {paymentPresentation!=="checking" && <button type="button" className="min-h-11 underline" onClick={() => void paymentMethods.refetch()}>Retry payment options</button>}
        </section>
      )}
      {handoff && (
        <SecureCheckoutHandoff
          tierLabel={TIER_LABEL[handoff.tier]}
          cycleLabel={handoff.cycle === "yearly" ? t("membership.cycle.yearly") : t("membership.cycle.monthly")}
        />
      )}
      {recoveryUnavailable && (
        <section role="alert" className="mx-auto mt-4 max-w-3xl px-6 text-sm text-amber-200">
          {t("mm.recovery")}
          <button type="button" className="ml-2 min-h-11 underline" onClick={restoreCheckoutRecovery}>{t("mm.recoveryBtn")}</button>
        </section>
      )}
      {/* D-157: friendly, provider-agnostic failure copy with explicit retry & dismiss. */}
      {checkoutError && (
        <section
          ref={(el) => {
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
          className="mx-auto mt-4 max-w-3xl px-6"
          data-testid="membership-checkout-error"
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--banner-danger-border)] bg-[var(--banner-danger-bg)] px-5 py-4 text-sm text-[var(--banner-danger-fg)] sm:flex-row sm:items-center sm:justify-between">
            <div role="status" className="flex-1 space-y-1">
              <p>
                {checkoutErrorMessage ??
                  (checkoutError.intentId
                    ? `${t("membership.checkoutUnavailable")} Retry the original ${TIER_LABEL[checkoutError.tier]} ${checkoutError.cycle} checkout or dismiss to choose another plan.`
                    : /not been charged/i.test(t("membership.checkoutUnavailable"))
                      ? t("membership.checkoutUnavailable")
                      : `${t("membership.checkoutUnavailable")} You have not been charged.`)}
              </p>
              {checkoutErrorMessage && /Billing/.test(checkoutErrorMessage) && (
                <Link to={"/membership/billing" as any} className="inline-flex min-h-11 items-center text-xs font-semibold underline">
                  Open Billing &amp; subscription status →
                </Link>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => subscribe(checkoutError.tier, checkoutError.cycle, Boolean(checkoutError.intentId))}
                disabled={!!busy || recoveryUnavailable || !hitpayAvailable}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-rose-500 px-5 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-rose-400 disabled:opacity-60"
              >
                {t("membership.checkoutRetry")}
              </button>
              <button
                type="button"
                data-testid="membership-checkout-dismiss"
                onClick={() => {
                  try { dismissMembershipAttempt(window.sessionStorage, checkoutError); } catch { /* ignore */ }
                  attemptRef.current = null;
                  setCheckoutError(null);
                  setCheckoutErrorMessage(null);
                }}
                disabled={!!busy}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--banner-danger-border)] px-4 py-2 text-xs font-semibold text-[var(--banner-danger-fg)] transition hover:bg-rose-500/15 disabled:opacity-60"
              >
                {t("mm.anotherPlan")}
              </button>
            </div>
          </div>
        </section>
      )}
      {/* PATCH-29b: trial members start paying the moment they press a paid
          plan. Confirm before the redirect, and name the plan they are moving
          to, so nobody learns it from their bank. */}
      <AlertDialog
        open={confirmTrial !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTrial(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start billing today?</AlertDialogTitle>
            <AlertDialogDescription>
              Your ILWIR+ free trial is active. Moving to
              {` ${confirmTrial ? TIER_LABEL[confirmTrial.tier] : "ILWIR+"} `}
              starts billing today and ends the trial. The trial days you have left are not added to
              the new plan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my trial</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy || !!checkoutError || recoveryUnavailable || !hitpayAvailable}
              onClick={() => {
                const target = confirmTrial;
                setConfirmTrial(null);
                if (target) void subscribe(target.tier, target.cycle, false, target.attempt ?? undefined);
              }}
            >
              Start billing
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* A switch replaces a live subscription. Name both plans and say what
          happens to the one being replaced before anything is cancelled. */}
      <AlertDialog
        open={confirmSwitch !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmSwitch(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Switch to {confirmSwitch ? TIER_LABEL[confirmSwitch.tier] : "this plan"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              You already have an active
              {` ${confirmSwitch ? TIER_LABEL[confirmSwitch.siblingTier] : ""} `}
              subscription. Switching cancels it at the end of the period you already paid for, and
              {` ${confirmSwitch ? TIER_LABEL[confirmSwitch.tier] : "the new plan"} `}
              billing starts today. Nothing is charged until you reach the payment page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              Keep {confirmSwitch ? TIER_LABEL[confirmSwitch.siblingTier] : "my plan"}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy || recoveryUnavailable || !hitpayAvailable}
              onClick={() => {
                const target = confirmSwitch;
                setConfirmSwitch(null);
                if (target) void subscribe(target.tier, target.cycle, false, target.attempt ?? undefined, true);
              }}
            >
              Switch to {confirmSwitch ? TIER_LABEL[confirmSwitch.tier] : ""}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* D-176: a downgrade cancels the live plan — confirm before charging. */}
      <AlertDialog
        open={confirmDowngrade !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDowngrade(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("membership.downgradeConfirmTitle", {
                tier: confirmDowngrade ? TIER_LABEL[confirmDowngrade.tier] : "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("membership.downgradeConfirmBody", {
                from: currentTier ? TIER_LABEL[currentTier] : "",
                to: confirmDowngrade ? TIER_LABEL[confirmDowngrade.tier] : "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("membership.downgradeKeep")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy || !!checkoutError || recoveryUnavailable || !hitpayAvailable}
              onClick={() => {
                const target = confirmDowngrade;
                setConfirmDowngrade(null);
                if (target) void subscribe(target.tier, target.cycle, false, target.attempt ?? undefined);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("membership.downgradeConfirmCta")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {isError && (
        <p role="status" className="mx-auto mt-4 max-w-3xl px-6 text-sm text-muted-foreground">
          {t("membership.statusUnavailable")} Current-plan indicators are hidden until it can be
          verified.
        </p>
      )}
      {/* Ended-state banner — graceful state when last paid tier lapsed to free. */}
      {ended && typeof ended.tier === "string" && ended.tier.length > 0 ? (
        <section className="mx-auto mt-6 max-w-3xl px-6">
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 px-5 py-4 text-sm text-amber-100">
            <p className="font-semibold">
              Your ILWIR {ended.tier.toUpperCase()} has ended — your data's safe.
            </p>
            <p className="mt-1 text-amber-100/80">
              {t("mm.reactivate")}
            </p>
            <button
              type="button"
              onClick={() => subscribe(ended.tier === "free" ? "pro" : (ended.tier as PaidTier))}
                disabled={!!busy || !!checkoutError || recoveryUnavailable || !hitpayAvailable}
              className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-amber-300 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-black hover:bg-amber-200"
            >
              Reactivate {ended.tier.toUpperCase()}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      ) : null}

      {/* Free-user 7-day trial CTA — one tap, no card. Hidden once trial_used or active. */}
      {!ended && membershipKnown && currentTier === "free" && !trialUsed ? (
        <section className="mx-auto mt-6 max-w-3xl px-6">
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-[var(--banner-emerald-border)] bg-[var(--banner-emerald-bg)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--banner-emerald-fg)]">
                <DiamondIcon className="h-4 w-4" /> {t("hk.trialTitle")}
              </p>
              <p className="mt-1 text-[13px] text-[var(--banner-emerald-fg)]/80">
                {t("hk.trialBody")}
              </p>
            </div>
            <button
              type="button"
              onClick={startFreeTrial}
              disabled={trialBusy}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-[var(--cta-emerald-bg)] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--cta-emerald-fg)] transition hover:opacity-90 disabled:opacity-60"
            >
              {trialBusy ? t("membership.cta.starting") : t("membership.cta.startTrial")}
            </button>
          </div>
        </section>
      ) : null}

      {membershipKnown && isTrial ? (
        <section className="mx-auto mt-6 max-w-3xl px-6" data-testid="membership-active-trial-banner">
          <div className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--banner-emerald-border)] bg-[var(--banner-emerald-bg)] px-5 py-4 text-sm text-[var(--banner-emerald-fg)] sm:flex-row sm:items-center sm:justify-between">
            <p className="font-medium">
              Your 7-day ILWIR+ free trial is active. Choose any paid plan below to lock in uninterrupted access.
            </p>
          </div>
        </section>
      ) : null}

      {/* Hero */}
      <section className="relative isolate px-6 pt-20 md:pt-24 pb-10 text-center max-w-3xl mx-auto">
        <div
          aria-hidden
          className="ambient-hero-emerald pointer-events-none absolute inset-x-0 top-6 -z-10 mx-auto h-72 max-w-lg blur-2xl"
        />
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.1]">
          {t("mm.hero")}
        </h1>
        <p className="mt-3 text-lg md:text-xl text-muted-foreground italic">No Ego. Just ILWIR.</p>

        <div className="mt-8 inline-flex items-center rounded-full border border-border bg-card p-1 shadow-sm">
          {(["monthly", "yearly"] as Cycle[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycle(c)}
                disabled={!!busy || Boolean(checkoutError?.intentId) || recoveryUnavailable || !!confirmDowngrade}
                aria-pressed={cycle === c}
              className={cn(
                "relative inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-sm rounded-full transition-colors",
                cycle === c
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c === "monthly" ? t("membership.cycle.monthly") : t("membership.cycle.yearly")}
              {c === "yearly" && (
                <span className="inline-flex items-center rounded-full border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[var(--badge-emerald-fg)] uppercase whitespace-nowrap">
                  {t("hk.monthsFree")}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Free anchor */}
        <div className="mt-6 mx-auto max-w-md flex items-center justify-between rounded-lg border border-border/60 bg-card/60 px-4 py-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Award className="h-4 w-4" /> {t("hk.freeHere")}
          </span>
          <span>
            {membershipKnown && currentTier === "free" ? t("membership.tier.yourCurrentPlan") : t("membership.tier.alwaysAvailable")}
          </span>
        </div>
      </section>

      {/* Tier cards */}
      <section className="px-4 md:px-6 pb-6">
        <div className="grid gap-6 md:grid-cols-3 max-w-6xl mx-auto items-stretch">
          {(["plus", "pro", "elite"] as PaidTier[]).map((tier) => {
            const d = TIER_DETAILS[tier];
            const price = cycle === "yearly" ? d.yearly : d.monthly;
            const perMo = cycle === "yearly" ? Math.round((d.yearly / 12) * 10) / 10 : d.monthly;
            const yearlySave = d.monthly * 12 - d.yearly;
            const isCurrent = membershipKnown && currentTier === tier && !isTrial;
            const isLower =
              membershipKnown && currentTier && !isTrial ? TIER_RANK[currentTier] > TIER_RANK[tier] : false;
            const ctaLabel = isCurrent ? t("membership.tier.currentPlan") : isLower ? t("membership.tier.downgrade") : t(d.cta);
            const myDeltas = deltas[tier];

            return (
              <div
                key={tier}
                id={`tier-${tier}`}
                className={cn("scroll-mt-24", d.popular && "md:-mt-4")}
              >
                <TiltCard
                  intensity={d.popular ? 12 : 8}
                  initialTiltY={d.popular ? -0.2 : 0}
                  className={cn("relative rounded-3xl p-[1.5px] bg-gradient-to-br", d.border)}
                >
                  <div
                    className={cn(
                      "relative rounded-3xl bg-card/95 backdrop-blur-md p-6 h-full flex flex-col",
                      d.glow,
                    )}
                  >
                    {d.popular && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-300 to-amber-500 px-3 py-1 text-[10px] font-bold tracking-widest text-black shadow-lg">
                        {/* T081: editorial recommendation, not a popularity claim. */}
                        {t("hk.recommended")}
                      </div>
                    )}

                    {tier === "elite" && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-amber-300/30"
                      />
                    )}

                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <d.Icon className={cn("h-5 w-5 shrink-0", d.accent)} />
                        <span className="text-sm font-semibold tracking-wide truncate">
                          {d.label}
                        </span>
                      </div>
                      {/* t("membership.tier.youAsTier") preview — forces the card's tier, not the user's real tier */}
                      <div className="flex flex-col items-center gap-1.5 shrink-0 w-[104px]">
                        <AvatarTier
                          userId={user?.id ?? null}
                          avatarUrl={previewAvatarUrl}
                          displayName={previewName}
                          tier={tier as DisplayTier}
                          size={64}
                          noOpen
                        />
                        <span
                          className="text-[11px] font-bold leading-tight text-center break-words [overflow-wrap:anywhere] line-clamp-2"
                          style={{
                            background: TIER_THEME[tier as DisplayTier].textGradient || undefined,
                            WebkitBackgroundClip: TIER_THEME[tier as DisplayTier].textGradient
                              ? "text"
                              : undefined,
                            WebkitTextFillColor: TIER_THEME[tier as DisplayTier].textGradient
                              ? "transparent"
                              : undefined,
                            color: TIER_THEME[tier as DisplayTier].textGradient
                              ? undefined
                              : TIER_THEME[tier as DisplayTier].accentSolid,
                          }}
                          title={previewName}
                        >
                          {previewName}
                        </span>
                        <span className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground leading-none text-center">
                          {(isCurrent ? t("hk.yourPlan") : t("hk.preview")) + " · " + d.label}{" "}
                          <d.Icon aria-hidden className="inline h-2.5 w-2.5 align-[-1px]" />
                        </span>
                      </div>
                    </div>

                    {/* Identity tagline */}
                    <p
                      className={cn(
                        "mt-1 text-[11px] font-bold uppercase tracking-[0.22em]",
                        d.accent,
                      )}
                    >
                      {t(d.identity)}
                    </p>

                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="text-sm text-muted-foreground">RM</span>
                      <span className="text-5xl font-bold tracking-tight">
                        <CountUp value={price} />
                      </span>
                      <span className="text-sm text-muted-foreground">
                        /{cycle === "yearly" ? "yr" : "mo"}
                      </span>
                    </div>

                    {/* Price reframe */}
                    <p className="mt-1 text-[12px] text-muted-foreground">
                      {cycle === "yearly"
                        ? `~RM${perMo}/mo · Save RM${yearlySave}/year`
                        : t(d.reframe(d.monthly))}
                    </p>

                    {/* Inheritance line */}
                    <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.18em] text-foreground/80">
                      {t("membership.tier.everythingInPlus", { tier: d.inheritFrom === "membership.tier.free" ? t("membership.tier.free") : d.inheritFrom })}
                    </p>

                    {/*
                      Was the Barakah Fund hero ("10% of your fees fund free
                      sessions for others. Watch the live giving counter grow.")
                      Removed 2026-09-06: there was no fund, no counter and no
                      payout - the perk sat in UNBUILT_PERKS while the headline
                      made an unconditional charitable claim. Replaced with the
                      three Elite store perks that are real and gated today:
                      store.freeShipping, store.discount10, store.earlyAccess72h.
                    */}
                    {tier === "elite" && (
                      <div className="mt-3 rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-300/15 via-amber-200/5 to-emerald-400/10 p-3">
                        <div className="flex items-center gap-2">
                          <Crown className="h-4 w-4 text-amber-200" />
                          <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-200">
                            {t("mm.lockerTitle")}
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] font-semibold text-foreground leading-snug">
                          {t("mm.lockerBody")}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {t("mm.lockerNote")}
                        </p>
                      </div>
                    )}

                    <ul className="mt-3 space-y-2.5 text-sm flex-1">
                      {myDeltas
                        .map((p) => (
                          <li key={p.key} className="flex items-start gap-2">
                            <Check className={cn("h-4 w-4 mt-0.5 shrink-0", d.accent)} />
                            <span>
                              {t(p.labelKey)}
                              {isPerkUnbuilt(p.key) && (
                                <PerkComingSoonBadge className="ml-3 inline-flex whitespace-nowrap rounded-full border border-amber-300/40 bg-amber-300/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-200" />
                              )}
                            </span>
                          </li>
                        ))}
                    </ul>

                    <Button
                      onClick={() => {
                        if (isLower) {
                          setConfirmDowngrade({
                            tier,
                            cycle,
                            attempt: captureMembershipAttempt(authBoot.getState(), tier, cycle),
                          });
                          return;
                        }
                        if (isTrial) {
                          setConfirmTrial({
                            tier,
                            cycle,
                            attempt: captureMembershipAttempt(authBoot.getState(), tier, cycle),
                          });
                          return;
                        }
                        subscribe(tier);
                      }}
                      disabled={isCurrent || !!busy || Boolean(checkoutError?.intentId) || recoveryUnavailable || !hitpayAvailable || paymentPresentation!=="ready"}
                      className={cn(
                        "mt-6 min-h-[44px] w-full font-semibold",
                        tier === "elite" &&
                          "bg-gradient-to-r from-amber-300 to-amber-500 text-black hover:opacity-90",
                      )}
                    >
                      {membershipPlanButtonLabel({isCurrent,payment:paymentPresentation,redirecting:busy === `${tier}-${cycle}`,actionLabel:ctaLabel})}
                    </Button>

                    {!isCurrent && (
                      <div className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                        <span>{paymentPresentation==="ready" ? t("membership.cta.secureCheckout") : paymentStatus}</span>
                      </div>
                    )}
                  </div>
                </TiltCard>
              </div>
            );
          })}
        </div>

        {/* Risk reversal */}
        <div className="mx-auto mt-6 max-w-6xl flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>{t("mm.cancelLong")}</span>
        </div>
      </section>

      {/* Deen forever band */}
      <section className="px-6 py-12 bg-black border-y border-amber-400/30">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-amber-300/90 tracking-[0.32em] text-[11px] font-bold uppercase">
            {t("mm.imanEyebrow")}
          </p>
          <h3 className="mt-3 font-display text-2xl md:text-3xl font-bold text-amber-100">
            {t("mm.deenTitle")}
          </h3>
          <p className="mt-3 text-sm md:text-base leading-relaxed text-amber-100/70">
            {t("mm.deenBody")}
          </p>
        </div>
      </section>

      {/* Compare all features — full PERK_MATRIX */}
      <section className="px-4 md:px-6 py-12 max-w-5xl mx-auto">
        <Accordion type="single" collapsible>
          <AccordionItem value="perks" className="border-border">
            <AccordionTrigger className="text-base">{t("membership.page.compareFeatures")}</AccordionTrigger>
            <AccordionContent>
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full min-w-[640px] text-xs md:text-sm">
                  <thead>
                    <tr className="text-left">
                      <th className="py-2 px-2 font-semibold">{t("membership.page.feature")}</th>
                      <th className="py-2 px-2 font-semibold text-center">Free</th>
                      <th className="py-2 px-2 font-semibold text-center">ILWIR+</th>
                      <th className="py-2 px-2 font-semibold text-center">Pro</th>
                      <th className="py-2 px-2 font-semibold text-center">Elite</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PERK_CATALOG.filter((row) => earlyAccessPromoEnabled || !row.key.startsWith("store.earlyAccess")).map((row) => (
                      <tr key={row.key} className="border-t border-border/40">
                        <td className="py-2 px-2">
                          {t(row.labelKey)}
                          {isPerkUnbuilt(row.key) && (
                            <PerkComingSoonBadge className="ml-3 rounded-full border border-amber-300/40 bg-amber-300/10 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-200" />
                          )}
                        </td>
                        {(["free", "plus", "pro", "elite"] as MembershipTier[]).map((t) => (
                          <td key={t} className="py-2 px-2 text-center">
                            {hasPerk(t, row.key) ? (
                              <Check className="h-4 w-4 mx-auto text-emerald-400" />
                            ) : (
                              <span className="text-muted-foreground/40">—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground">
                Worship features (prayer, Qibla, azkar, duas) are free for every tier.
              </p>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="faq" className="border-border">
            <AccordionTrigger className="text-base">{t("hk.faq")}</AccordionTrigger>
            <AccordionContent className="space-y-3 text-sm text-muted-foreground">
              <div>
                <strong className="text-foreground">{t("mm.faqCancelQ")}</strong> {t("mm.faqCancelA")}
              </div>
              <div>
                <strong className="text-foreground">{t("mm.faqPayQ")}</strong> {t("mm.faqPayA")}
              </div>
              <div>
                <strong className="text-foreground">{t("mm.faqDownQ")}</strong>{" "}
                {t("mm.faqDownA")}
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        {/* Footer risk reversal */}
        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>{t("mm.cancelShort")}</span>
        </div>
      </section>
    </div>
  );
                            }

