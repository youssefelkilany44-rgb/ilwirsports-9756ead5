/**
 * /membership/success — premium "Welcome to the club" sequence.
 *
 * Beats:
 *  0. Confirming — bounded poll on confirmMembershipCheckoutReturn (fail-closed).
 *     If never confirmed, fall back to a calm "we'll email you" state.
 *  1. Reveal — CompletionScene with tier-tuned tone + medallion + chime.
 *  2. Unlocked — perks animate in one-by-one (read-only from TIER_PERKS).
 *  3. Make it count — primary/secondary/tertiary/quiet CTAs in order.
 *  4. Trust footer — receipt + renewal date + cancel link to /membership/billing.
 *  5. Share — opens the EXISTING PlayerCardExportSheet (PNG export reused).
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
  Loader2,
  XCircle,
  Crown,
  Sparkles,
  Zap,
  IdCard,
  Tag,
  Share2,
  ShoppingBag,
  Receipt,
} from "lucide-react";
import { toast } from "sonner";
import { confirmMembershipCheckoutReturn } from "@/lib/membership-billing.functions";
import { getMyMembershipDetail } from "@/lib/membership-admin.functions";
import { getPlayerQuickProfile } from "@/lib/player-identity.functions";
import { useAuthReady } from "@/hooks/use-user-id";
import {
  TIER_LABEL,
  type MembershipTier,
} from "@/lib/membership-perks";
import { memberDiscountPct } from "@/lib/store-pricing";
import {
  CompletionScene,
  PremiumButton,
  type CompletionTone,
} from "@/components/ui/ilwir";
import { PlayerCardExportSheet } from "@/components/identity/PlayerCardExportSheet";

type SuccessSearch = {
  intent?: string;
  status?: string;
  reference?: string;
};

export const Route = createFileRoute("/membership/success")({
  validateSearch: (search: Record<string, unknown>): SuccessSearch => ({
    intent: typeof search.intent === "string" ? search.intent : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
    reference:
      typeof search.reference === "string" ? search.reference : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Welcome to ILWIR — Membership activated" },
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
    Icon: typeof Sparkles;
    cardName: "Starter" | "Holo" | "Crown";
    perks: string[];
  }
> = {
  plus: {
    tone: "gold",
    Icon: Sparkles,
    cardName: "Starter",
    perks: [
      "Unlimited hosting",
      "Featured session badge",
      "Full session history",
      "Advanced weather & ETA",
      "ILWIR+ gold profile badge",
    ],
  },
  pro: {
    tone: "violet",
    Icon: Zap,
    cardName: "Holo",
    perks: [
      "Top of Sessions placement",
      "3 clubs + featured listings",
      "AI advanced insights",
      "Store −5% & priority support",
      "Monthly 24h session boost",
    ],
  },
  elite: {
    tone: "gold",
    Icon: Crown,
    cardName: "Crown",
    perks: [
      "Top of Home placement",
      "Unlimited clubs + Elite ring",
      "Store −10% + free shipping",
      "Barakah Fund contributor",
      "Concierge VIP support",
    ],
  },
};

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
  | { status: "active"; tier: PaidTier }
  | { status: "pending" };

function MembershipSuccessPage() {
  const search = Route.useSearch();
  const qc = useQueryClient();
  const confirmReturn = useServerFn(confirmMembershipCheckoutReturn);
  const [state, setState] = useState<PollState>({ status: "activating" });

  // Beat 0 — bounded poll (~60s, tolerates real ~1m43s tail via graceful pending)
  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!search.intent) {
        setState({ status: "pending" });
        return;
      }
      const MAX_ATTEMPTS = 30; // 30 × 2s = 60s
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
          const tier = (result?.tier ?? "pro") as PaidTier;
          setState({ status: "active", tier });
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (!cancelled) setState({ status: "pending" });
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [confirmReturn, qc, search.intent, search.reference, search.status]);

  if (state.status === "activating") {
    return <ConfirmingState />;
  }
  if (state.status === "pending") {
    return <PendingState />;
  }
  return <CelebrationState tier={state.tier} />;
}

// ---------- Beat 0 — Confirming ----------

function ConfirmingState() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <Loader2 className="h-10 w-10 animate-spin text-gold" />
      <h1 className="mt-5 font-display text-3xl font-black text-pearl">
        Confirming your membership
      </h1>
      <p className="mt-2 text-sm text-mist">
        We're locking in your ILWIR perks — this only takes a moment.
      </p>
    </main>
  );
}

function PendingState() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
      <XCircle className="h-10 w-10 text-amber-300" />
      <h1 className="mt-5 font-display text-3xl font-black text-pearl">
        Almost there
      </h1>
      <p className="mt-2 max-w-sm text-sm text-mist">
        Your bank is still confirming the payment. We'll email you the moment
        it's active — no action needed.
      </p>
      <Link
        to="/membership/billing"
        className="mt-6 rounded-full border border-white/15 px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-pearl hover:border-gold/60"
      >
        View billing
      </Link>
    </main>
  );
}

// ---------- Beats 1–5 — Celebration ----------

function CelebrationState({ tier }: { tier: PaidTier }) {
  const preset = TIER_PRESENTATION[tier];
  const label = TIER_LABEL[tier];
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
  const handle = profile.data?.profile?.username ?? null;
  const displayName =
    profile.data?.profile?.display_name ??
    profile.data?.profile?.username ??
    "Player";

  const [shareOpen, setShareOpen] = useState(false);

  const discountPct = useMemo(() => memberDiscountPct(tier), [tier]);

  function goPlayerCard() {
    if (handle) {
      nav({ to: "/u/$handle", params: { handle } });
    } else {
      nav({ to: "/profile" });
    }
  }

  function claimDiscount() {
    if (discountPct > 0) {
      toast.success(`Your ${discountPct}% member discount is live`, {
        description: "It's auto-applied to every cart while your membership is active.",
      });
    } else {
      toast.success("Member perks unlocked", {
        description: "Early-access drops and ILWIR+ tools are now available.",
      });
    }
    nav({ to: "/store" });
  }

  const Icon = preset.Icon;

  return (
    <>
      <CompletionScene
        open
        tone={preset.tone}
        eyebrow="Alhamdulillah"
        title={`You're ILWIR ${label}.`}
        subtitle="Welcome to the inner circle."
        icon={Icon}
      >
        <div className="flex flex-col gap-5">
          {/* Beat 2 — perks reveal */}
          <ul className="flex flex-col gap-2">
            {preset.perks.map((perk, i) => (
              <motion.li
                key={perk}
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
                  <Sparkles className="h-4 w-4" />
                </span>
                <span className="text-[13px] font-semibold text-pearl">
                  {perk}
                </span>
                <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-300" />
              </motion.li>
            ))}
          </ul>

          {/* Beat 3 — CTAs (ordered) */}
          <div className="flex flex-col gap-2.5">
            <PremiumButton
              variant={preset.tone === "violet" ? "primary" : "gold"}
              onClick={goPlayerCard}
              className="w-full"
            >
              <IdCard className="h-4 w-4" />
              View my {preset.cardName} Player Card
            </PremiumButton>
            <PremiumButton
              variant="ghost"
              onClick={claimDiscount}
              className="w-full"
            >
              <Tag className="h-4 w-4" />
              {discountPct > 0
                ? `Claim my ${discountPct}% member discount`
                : "Open the member Locker"}
            </PremiumButton>
            <PremiumButton
              variant="outline"
              onClick={() => setShareOpen(true)}
              className="w-full"
              disabled={!handle}
            >
              <Share2 className="h-4 w-4" />
              Share my player card
            </PremiumButton>
            <button
              type="button"
              onClick={() => nav({ to: "/store" })}
              className="mt-1 inline-flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-mist hover:text-pearl"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Explore early-access drops
            </button>
          </div>

          {/* Beat 4 — trust footer */}
          <Link
            to="/membership/billing"
            className="mt-2 flex items-center justify-center gap-2 text-[11px] font-medium text-mist hover:text-pearl"
          >
            <Receipt className="h-3.5 w-3.5" />
            Receipt sent
            {renewal ? <> · Renews {renewal}</> : null}
            {" · "}Cancel anytime in Settings
          </Link>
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
