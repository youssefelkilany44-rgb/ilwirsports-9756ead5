/**
 * /membership/success — tier-specific premium arrival experience.
 *
 * Copy rules (strict):
 *  - Never use "club", "inner circle", "perks", "benefits", or "rewards".
 *  - Voice: simple, friendly, sporty-premium. Second person. Active verbs.
 *  - Brand sign-off: "No Ego. Just ILWIR." + 5 pillars strip.
 *
 * Read-only display only. Does not mutate XP, perks, RLS, or award logic.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  XCircle,
  Crown,
  Zap,
  IdCard,
  Tag,
  Share2,
  ShoppingBag,
  Receipt,
} from "lucide-react";
import { toast } from "sonner";
import { APP_ORIGIN } from "@/lib/routes";
import { confirmMembershipCheckoutReturn } from "@/lib/membership-billing.functions";
import { getMyMembershipReceiptStatus } from "@/lib/membership-lifecycle.functions";
import { getMyMembershipDetail } from "@/lib/membership-admin.functions";
import { getPlayerQuickProfile } from "@/lib/player-identity.functions";
import { useAuthReady } from "@/hooks/use-user-id";
import { type MembershipTier, hasPerk } from "@/lib/membership-perks";
import { useFeatureFlag } from "@/lib/feature-flags";
import { memberDiscountPct, eliteGetsFreeShipping } from "@/lib/store-pricing";
import { CompletionScene, PremiumButton, type CompletionTone } from "@/components/ui/ilwir";
import { PlayerCardExportSheet } from "@/components/identity/PlayerCardExportSheet";
import { usePlaybookStore } from "@/lib/playbook-store";
import { ActivationProgress } from "@/components/membership/ActivationProgress";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type SuccessSearch = {
  intent?: string;
  status?: string;
  reference?: string;
};

export const Route = createFileRoute("/membership/success")({
  validateSearch: (search: Record<string, unknown>): SuccessSearch => ({
    intent: typeof search.intent === "string" ? search.intent : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
    reference: typeof search.reference === "string" ? search.reference : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Membership payment - ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: MembershipSuccessPage,
});

// ---------- tier presentation (read-only) ----------

type PaidTier = Exclude<MembershipTier, "free">;

const TIER_PRESENTATION: Record<
  PaidTier,
  {
    tone: CompletionTone;
    Icon: typeof DiamondIcon;
    cardName: "Gold" | "Holo" | "Crown";
    label: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    unlocked: string[];
    shareCaption: string;
  }
> = {
  plus: {
    tone: "gold",
    Icon: DiamondIcon,
    cardName: "Gold",
    label: "ILWIR+",
    eyebrow: "Alhamdulillah · Welcome to ILWIR+",
    title: "You're ILWIR+.",
    subtitle: "Your edge starts now. Member pricing, smarter play.",
    unlocked: [
      "Host as many sessions as you want",
      "Keep your full session history forever",
      "Advanced weather & ETA on every match",
      "Early access to drops — 48h ahead",
      "A gold mark on your Player Card",
    ],
    shareCaption: "My game just got an edge. I'm ILWIR+. No Ego. Just ILWIR.",
  },
  pro: {
    tone: "mixed",
    Icon: Zap,
    cardName: "Holo",
    label: "Pro",
    eyebrow: "Alhamdulillah · Welcome to Pro",
    title: "You're ILWIR Pro.",
    subtitle: "This is how the serious ones play. Show up bigger. Save more. Win more.",
    unlocked: [
      "Run up to 3 communities",
      "Advanced AI insights on your game",
      "5% off the Locker, auto-applied at checkout",
      "10% off platform fees",
      "One free 24h XP Boost every month — double XP",
      "Holographic Pro mark on your Player Card",
    ],
    shareCaption: "Stepped up — ILWIR Pro now. 👊 No Ego. Just ILWIR.",
  },
  elite: {
    tone: "gold",
    Icon: Crown,
    cardName: "Crown",
    label: "Elite",
    eyebrow: "Alhamdulillah · Welcome to Elite",
    title: "You're ILWIR Elite.",
    subtitle: "You're at the top now. Lead the way — that's the ILWIR standard.",
    unlocked: [
      "Run unlimited communities · Elite ring on your name",
      "10% off the Locker + free shipping, auto-applied",
      "First in line for every drop — 72h early",
      "25% off platform fees",
      "One free 7-day XP Boost every month — double XP",
    ],
    shareCaption: "Top of the game. ILWIR Elite. 👑 No Ego. Just ILWIR.",
  },
};

const PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"];

function formatRenewal(iso: string | null | undefined): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

// ---------- page ----------

type PollState =
  | { status: "activating" }
  | { status: "active"; tier: PaidTier; finalizing: boolean }
  | { status: "pending" }
  | { status: "sandbox_confirmed" };

function paidTierFrom(raw: unknown): PaidTier | null {
  return raw === "plus" || raw === "pro" || raw === "elite" ? (raw as PaidTier) : null;
}

function tierLabel(tier: PaidTier) {
  return tier === "plus" ? "ILWIR+" : tier === "pro" ? "Pro" : "Elite";
}

function notifyActivationLive(tier: PaidTier, key: string) {
  try {
    const storageKey = `ilwir.membership.activation.toast.${key}`;
    if (typeof window !== "undefined") {
      if (window.localStorage.getItem(storageKey) === "1") return;
      window.localStorage.setItem(storageKey, "1");
    }
    toast.success(`Your ILWIR ${tierLabel(tier)} is live 🎉`, { duration: 4500 });
  } catch {
    try {
      toast.success(`Your ILWIR ${tierLabel(tier)} is live 🎉`, { duration: 4500 });
    } catch {}
  }
}

function MembershipSuccessPage() {
  const search = Route.useSearch();
  const qc = useQueryClient();
  const confirmReturn = useServerFn(confirmMembershipCheckoutReturn);
  // The return URL is not an authority for the purchased tier. Wait for the
  // server confirmation result so a missing/stale query value cannot paint Pro.
  const optimisticTier: PaidTier | null = null;
  const [state, setState] = useState<PollState>(
    optimisticTier
      ? { status: "active", tier: optimisticTier, finalizing: true }
      : { status: "activating" },
  );
  const activationToastKey =
    search.intent ??
    search.reference ??
    `${optimisticTier ?? "membership"}:${search.status ?? "direct"}`;

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!search.intent) {
        if (!optimisticTier) setState({ status: "pending" });
        return;
      }
      const MAX_ATTEMPTS = 60;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        try {
          const result = await confirmReturn({
            data: {
              intent_id: search.intent,
              status: search.status,
              reference: search.reference,
            },
          });
          if (cancelled) return;
          qc.invalidateQueries({ queryKey: ["membership"] });
          qc.invalidateQueries({ queryKey: ["my-membership-detail"] });
          qc.invalidateQueries({ queryKey: ["my-membership-detail-billing"] });
          qc.invalidateQueries({ queryKey: ["my-billing"] });
          if (result?.state === "sandbox_confirmed") {
            setState({ status: "sandbox_confirmed" });
            return;
          }
          const tier = result?.ok === true && result.state === "active" ? paidTierFrom(result.tier) : null;
          if (!tier) {
            await new Promise((r) => setTimeout(r, 2000));
            if (cancelled) return;
            continue;
          }
          notifyActivationLive(tier, activationToastKey);
          setState({ status: "active", tier, finalizing: false });
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (!cancelled && !optimisticTier) setState({ status: "pending" });
      if (!cancelled && optimisticTier) {
        // Keep optimistic active but stop the finalizing line.
        setState({ status: "active", tier: optimisticTier, finalizing: false });
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [
    confirmReturn,
    qc,
    search.intent,
    search.reference,
    search.status,
    optimisticTier,
    activationToastKey,
  ]);

  if (state.status === "activating") {
    return <ActivationProgress />;
  }
  if (state.status === "sandbox_confirmed") return <SandboxConfirmedState />;
  if (state.status === "pending") {
    return <PendingState />;
  }
  return (
    <CelebrationState
      tier={state.tier}
      finalizing={state.finalizing}
      activationToastKey={activationToastKey}
    />
  );
}

// ---------- Beat 0 — Confirming ----------
// (Replaced by ActivationProgress)

function SandboxConfirmedState() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <CheckCircle2 className="h-10 w-10 text-amber-300" aria-hidden="true" />
      <h1 className="mt-5 font-display text-3xl font-black text-pearl">Test payment confirmed</h1>
      <p className="mt-2 max-w-sm text-sm text-mist">
        This was a Sandbox payment. It does not activate a real paid membership or unlock paid features.
      </p>
      <Link to="/membership/billing" className="mt-6 inline-flex min-h-[44px] items-center rounded-full border border-white/15 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-pearl hover:border-gold/60">
        View billing
      </Link>
    </main>
  );
}

function PendingState() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <XCircle className="h-10 w-10 text-amber-300" />
      <h1 className="mt-5 font-display text-3xl font-black text-pearl">Confirming your payment</h1>
      <p className="mt-2 max-w-sm text-sm text-mist">
        Your payment is not yet confirmed. Check Billing for the recorded status. If it remains pending or failed, contact support before paying again.
      </p>
      <Link
        to="/membership/billing"
        className="mt-6 inline-flex min-h-[44px] items-center rounded-full border border-white/15 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-pearl hover:border-gold/60"
      >
        View billing
      </Link>
    </main>
  );
}

// ---------- Beats 1–5 — Celebration ----------

function CelebrationState({
  tier,
  finalizing,
  activationToastKey,
}: {
  tier: PaidTier;
  finalizing: boolean;
  activationToastKey: string;
}) {
  const preset = TIER_PRESENTATION[tier];
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const nav = useNavigate();
  const { user } = useAuthReady();
  const fetchDetail = useServerFn(getMyMembershipDetail);
  const fetchQuick = useServerFn(getPlayerQuickProfile);

  const detail = useQuery({
    queryKey: ["my-membership-detail-success"],
    queryFn: () => fetchDetail(),
    staleTime: 30_000,
  });

  const profile = useQuery({
    queryKey: ["success-self-profile", user?.id ?? null],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: () => fetchQuick({ data: { userId: user!.id } }),
  });

  const renewal = formatRenewal(detail.data?.period_end);
  const autoRenew = detail.data?.cancel_at_period_end === false;
  const handle = profile.data?.username ?? null;
  const displayName = profile.data?.display_name ?? profile.data?.username ?? "Player";

  const receiptStatusFn = useServerFn(getMyMembershipReceiptStatus);
  const receiptStatus = useQuery({
    queryKey: ["my-membership-receipt-status", user?.id ?? null],
    queryFn: () => receiptStatusFn(),
    enabled: !!user?.id,
    refetchInterval: (q) => ((q.state.data as any)?.sent ? false : 4000),
    staleTime: 0,
  });
  const receiptEmailed = !!(receiptStatus.data as any)?.sent;

  const [shareOpen, setShareOpen] = useState(false);
  const startPlaybook = usePlaybookStore((s) => s.start);
  const markPlay = usePlaybookStore((s) => s.mark);

  useEffect(() => {
    // Key the playbook to this membership row so a re-subscribe starts fresh.
    startPlaybook(tier, detail.data?.id ?? null);
    notifyActivationLive(tier, activationToastKey);
  }, [tier, detail.data?.id, startPlaybook, activationToastKey]);

  const discountPct = useMemo(() => memberDiscountPct(tier), [tier]);
  const hasEarlyAccess = earlyAccessPromoEnabled &&
    (hasPerk(tier, "store.earlyAccess48h") || hasPerk(tier, "store.earlyAccess72h"));
  const earlyHours = hasPerk(tier, "store.earlyAccess72h") ? 72 : 48;
  const freeShipping = eliteGetsFreeShipping(tier);

  function goPlayerCard() {
    markPlay("card.reveal");
    if (handle) {
      nav({ to: "/u/$handle", params: { handle } });
    } else {
      nav({ to: "/profile" });
    }
  }

  function shopWithMemberPricing() {
    markPlay("store.discount");
    toast.success(`Your ${discountPct}% member pricing is live`, {
      description: freeShipping
        ? "Auto-applied at checkout — and shipping's on us."
        : "Auto-applied to every cart while your membership is active.",
    });
    nav({ to: "/store" });
  }

  function goDrops() {
    try {
      window.sessionStorage.setItem("ilwir.drops.celebrate", "1");
    } catch {}
    nav({ to: "/store" });
  }

  const Icon = preset.Icon;

  return (
    <>
      <CompletionScene
        open
        tone={preset.tone}
        eyebrow={preset.eyebrow}
        title={preset.title}
        subtitle={preset.subtitle}
        icon={Icon}
      >
        <div className="flex flex-col gap-5">
          {/* Beat 2 — What you unlocked */}
          <div>
            <p className="mb-2 px-1 font-display text-[10px] font-black uppercase tracking-[0.28em] text-gold/80">
              What you unlocked
            </p>
            <ul className="flex flex-col gap-2">
              {preset.unlocked.filter((line) => earlyAccessPromoEnabled || !/early access|first in line for every drop/i.test(line)).map((line, i) => (
                <motion.li
                  key={line}
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{
                    delay: 0.55 + i * 0.18,
                    duration: 0.45,
                    ease: [0.2, 0.7, 0.3, 1],
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left backdrop-blur-md"
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">
                    <DiamondIcon className="h-4 w-4" />
                  </span>
                  <span className="text-[13px] font-semibold text-pearl">{line}</span>
                  <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-300" />
                </motion.li>
              ))}
            </ul>
          </div>

          {/*
            Barakah Fund hero removed 2026-09-06. It claimed "10% of your fees
            fund free sessions for others" with a "live giving counter" - there
            was no fund, no counter and no payout, and the perk sat in
            UNBUILT_PERKS while this headline made the claim unconditionally.
            Replaced with the Elite store benefits that are real and gated today.
          */}
          {tier === "elite" ? (
            <section
              aria-label="Elite store benefits"
              className="overflow-hidden rounded-3xl border border-gold/40 bg-gradient-to-br from-gold/15 via-gold/5 to-emerald-glow/10 p-4"
            >
              <p className="font-display text-[10px] font-black uppercase tracking-[0.3em] text-gold">
                I lead &amp; earn it &middot; The Locker
              </p>
              <p className="mt-1 font-display text-[14px] font-bold text-pearl">
                Free shipping, 10% off, every drop 72 hours early.
              </p>
              <p className="mt-0.5 text-[12px] text-mist">
                Applied automatically at checkout.
              </p>
            </section>
          ) : null}

          {/* Beat 3 — CTAs (ordered) */}
          <div className="flex flex-col gap-2.5">
            <PremiumButton
              variant={preset.tone === "mixed" ? "primary" : "gold"}
              onClick={goPlayerCard}
              className="w-full"
            >
              <IdCard className="h-4 w-4" />
              See my {preset.cardName} Player Card
            </PremiumButton>
            {discountPct > 0 ? (
              <PremiumButton variant="ghost" onClick={shopWithMemberPricing} className="w-full">
                <Tag className="h-4 w-4" />
                Shop with member pricing ({discountPct}% off{freeShipping ? " + free shipping" : ""}
                )
              </PremiumButton>
            ) : null}
            <PremiumButton
              variant="outline"
              onClick={() => {
                markPlay("card.share");
                // One-tap: always open the export sheet immediately when
                // signed in. The sheet itself renders Download + Copy link
                // on desktop and native share on mobile.
                if (user?.id) {
                  setShareOpen(true);
                  return;
                }
                // Truly anonymous fallback — copy link silently.
                const url = APP_ORIGIN;
                try {
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    navigator.clipboard.writeText(url);
                    toast.success("Link copied — share it anywhere");
                  }
                } catch {
                  /* silent */
                }
              }}
              className="w-full"
            >
              <Share2 className="h-4 w-4" />
              Share my card
            </PremiumButton>
            <Link
              to="/membership/playbook"
              className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-gold/40 bg-gold/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-gold hover:bg-gold/10"
            >
              <DiamondIcon className="h-3.5 w-3.5" />
              Open your Playbook
            </Link>
            {hasEarlyAccess ? (
              <button
                type="button"
                onClick={goDrops}
                className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist hover:text-pearl"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                See drops ({earlyHours}h early access)
              </button>
            ) : null}
          </div>

          {/* Beat 4 — trust footer + pillars + sign-off */}
          <div className="mt-2 flex flex-col items-center gap-3">
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium text-mist">
              <Receipt className="h-3.5 w-3.5" />
              {receiptEmailed
                ? "Receipt emailed · saved in Billing"
                : "Your receipt is saved in Billing"}
              {renewal ? (
                autoRenew ? (
                  <> · Next renewal {renewal}</>
                ) : (
                  <> · Active until {renewal} · renew anytime</>
                )
              ) : null}
            </div>
            {finalizing || !receiptEmailed ? (
              <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
                Finalizing your receipt…
              </p>
            ) : null}
            <Link
              to="/membership/billing"
              className="text-[10px] font-medium uppercase tracking-[0.22em] text-mist hover:text-pearl"
            >
              Manage your plan in Settings
            </Link>
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
              {PILLARS.map((p, i) => (
                <span key={p} className="flex items-center gap-2">
                  {i > 0 ? <span className="text-gold">·</span> : null}
                  {p}
                </span>
              ))}
            </div>
            <p className="font-display text-[11px] font-black uppercase tracking-[0.3em] text-gold/90">
              No Ego. Just ILWIR.
            </p>
          </div>
        </div>
      </CompletionScene>

      {/* Beat 5 — share via existing PNG export */}
      {handle && user?.id ? (
        <PlayerCardExportSheet
          open={shareOpen}
          onOpenChange={setShareOpen}
          userId={user.id}
          handle={handle}
          displayName={displayName}
        />
      ) : null}
    </>
  );
}
