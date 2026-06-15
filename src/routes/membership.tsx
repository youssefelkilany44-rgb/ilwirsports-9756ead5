/**
 * MEM-3 — /membership: premium 3D upgrade page.
 *
 * Reuses MEM-2 (`startMembershipCheckout`, `submitMembershipDuitnowReceipt`).
 * Behind the `memberships` feature flag: when off, renders a tasteful
 * coming-soon panel. Mobile-first, GPU-friendly transforms only, motion
 * preference respected via <TiltCard/>.
 */
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Sparkles, Crown, Zap, Award, Check, ChevronRight, Banknote } from "lucide-react";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useMembership } from "@/hooks/use-membership";
import {
  startMembershipCheckout,
  submitMembershipDuitnowReceipt,
} from "@/lib/membership-billing.functions";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";
import { TiltCard } from "@/components/membership/TiltCard";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/membership")({
  head: () => ({
    meta: [
      { title: "Choose your level — ILWIR Membership" },
      {
        name: "description",
        content:
          "ILWIR Plus, Pro and Elite. No ego. Just ILWIR. Worship features always free.",
      },
      { property: "og:title", content: "Choose your level — ILWIR" },
      {
        property: "og:description",
        content: "Unlock host tools, store perks, and the Elite circle.",
      },
    ],
  }),
  component: MembershipPage,
});

type PaidTier = "plus" | "pro" | "elite";
type Cycle = "monthly" | "yearly";

const TIER_DETAILS: Record<
  PaidTier,
  {
    label: string;
    Icon: typeof Sparkles;
    crest: string;
    monthly: number;
    yearly: number;
    glow: string;
    border: string;
    accent: string;
    perks: string[];
    popular?: boolean;
  }
> = {
  plus: {
    label: "ILWIR+",
    Icon: Sparkles,
    crest: "🌿",
    monthly: 12,
    yearly: 120,
    glow: "shadow-[0_0_60px_-15px_oklch(0.78_0.17_156/0.35)]",
    border: "from-emerald-400/60 via-emerald-500/20 to-emerald-400/60",
    accent: "text-emerald-300",
    perks: [
      "Unlimited hosting",
      "Featured session badge",
      "Full session history",
      "Advanced weather & ETA",
      "ILWIR+ gold profile badge",
    ],
  },
  pro: {
    label: "Pro",
    Icon: Zap,
    crest: "⚡",
    monthly: 29,
    yearly: 290,
    glow: "shadow-[0_0_80px_-12px_oklch(0.78_0.17_156/0.55)]",
    border: "from-amber-300/70 via-emerald-400/30 to-amber-300/70",
    accent: "text-amber-200",
    perks: [
      "Top of Sessions placement",
      "3 clubs + featured listings",
      "AI advanced insights",
      "Store -5% & priority support",
      "Monthly 24h session boost",
    ],
    popular: true,
  },
  elite: {
    label: "Elite",
    Icon: Crown,
    crest: "👑",
    monthly: 59,
    yearly: 590,
    glow: "shadow-[0_0_100px_-10px_oklch(0.92_0.16_84/0.6)]",
    border: "from-amber-200 via-amber-400 to-amber-200",
    accent: "text-amber-100",
    perks: [
      "Top of Home placement",
      "Unlimited clubs + Elite ring",
      "Store -10% + free shipping",
      "Barakah Fund contributor",
      "Concierge VIP support",
    ],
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
  return pathname === "/membership" ? <MembershipLanding /> : <Outlet />;
}

function MembershipLanding() {
  const flag = useFeatureFlag("memberships");
  const { tier: currentTier } = useMembership();
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const checkoutFn = useServerFn(startMembershipCheckout);
  const duitnowFn = useServerFn(submitMembershipDuitnowReceipt);

  // Allow #plus / #pro / #elite deep links to scroll
  useEffect(() => {
    if (typeof window === "undefined") return;
    const h = window.location.hash.replace("#", "");
    if (h) document.getElementById(`tier-${h}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const TIER_RANK: Record<MembershipTier, number> = {
    free: 0,
    plus: 1,
    pro: 2,
    elite: 3,
  };

  async function subscribe(tier: PaidTier) {
    setBusy(`${tier}-${cycle}`);
    try {
      const r = await checkoutFn({ data: { tier, cycle } });
      if (!r?.url) throw new Error("Checkout couldn't start — please try again");
      window.location.href = r.url;
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't start checkout");
    } finally {
      setBusy(null);
    }
  }

  async function duitnow(tier: PaidTier) {
    setBusy(`duitnow-${tier}`);
    try {
      await duitnowFn({ data: { tier, cycle: "yearly" } });
      toast.success("Receipt submitted — staff will review shortly.");
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't submit receipt");
    } finally {
      setBusy(null);
    }
  }

  if (!flag.enabled) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-6 bg-background text-foreground">
        <div className="max-w-md text-center space-y-4">
          <div className="text-5xl">👑</div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Membership · Coming soon
          </h1>
          <p className="text-muted-foreground">
            {flag.message ?? "We're polishing the ILWIR membership experience."}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            Back to home <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background via-background to-black text-foreground">
      {/* Hero */}
      <section className="px-6 pt-16 pb-10 text-center max-w-3xl mx-auto">
        <h1 className="text-4xl md:text-6xl font-bold tracking-tight">
          CHOOSE YOUR LEVEL.
        </h1>
        <p className="mt-3 text-lg md:text-xl text-muted-foreground italic">
          No Ego. Just ILWIR.
        </p>

        <div className="mt-8 inline-flex items-center rounded-full border border-border bg-card p-1 shadow-sm">
          {(["monthly", "yearly"] as Cycle[]).map((c) => (
            <button
              key={c}
              onClick={() => setCycle(c)}
              className={cn(
                "relative px-5 py-2 text-sm rounded-full transition-colors",
                cycle === c
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c === "monthly" ? "Monthly" : "Yearly"}
              {c === "yearly" && (
                <span className="ml-2 text-[10px] font-semibold text-emerald-400">
                  2 MONTHS FREE
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Free reference bar */}
        <div className="mt-6 mx-auto max-w-md flex items-center justify-between rounded-lg border border-border/60 bg-card/60 px-4 py-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Award className="h-4 w-4" /> Free
          </span>
          <span>
            {currentTier === "free" ? "Your current plan" : "Always available"}
          </span>
        </div>
      </section>

      {/* Tier cards */}
      <section className="px-4 md:px-6 pb-12">
        <div className="grid gap-6 md:grid-cols-3 max-w-6xl mx-auto items-stretch">
          {(["plus", "pro", "elite"] as PaidTier[]).map((tier) => {
            const d = TIER_DETAILS[tier];
            const price = cycle === "yearly" ? d.yearly : d.monthly;
            const isCurrent = currentTier === tier;
            const isLower = TIER_RANK[currentTier] > TIER_RANK[tier];
            const ctaLabel = isCurrent
              ? "Current plan"
              : isLower
                ? "Manage"
                : currentTier === "free"
                  ? "Subscribe"
                  : "Upgrade";

            return (
              <div
                key={tier}
                id={`tier-${tier}`}
                className={cn("scroll-mt-24", d.popular && "md:-mt-4")}
              >
                <TiltCard
                  intensity={d.popular ? 12 : 8}
                  initialTiltY={d.popular ? -0.2 : 0}
                  className={cn(
                    "relative rounded-3xl p-[1.5px] bg-gradient-to-br",
                    d.border,
                  )}
                >
                  <div
                    className={cn(
                      "relative rounded-3xl bg-card/95 backdrop-blur-md p-6 h-full flex flex-col",
                      d.glow,
                    )}
                  >
                    {d.popular && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-300 to-amber-500 px-3 py-1 text-[10px] font-bold tracking-widest text-black shadow-lg">
                        MOST POPULAR
                      </div>
                    )}

                    {tier === "elite" && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-amber-300/30"
                      />
                    )}

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <d.Icon className={cn("h-5 w-5", d.accent)} />
                        <span className="text-sm font-semibold tracking-wide">
                          {d.label}
                        </span>
                      </div>
                      <span className="text-2xl">{d.crest}</span>
                    </div>

                    <div className="mt-6 flex items-baseline gap-1">
                      <span className="text-sm text-muted-foreground">RM</span>
                      <span className="text-5xl font-bold tracking-tight">
                        <CountUp value={price} />
                      </span>
                      <span className="text-sm text-muted-foreground">
                        /{cycle === "yearly" ? "yr" : "mo"}
                      </span>
                    </div>

                    <ul className="mt-6 space-y-2.5 text-sm flex-1">
                      {d.perks.map((p) => (
                        <li key={p} className="flex items-start gap-2">
                          <Check className={cn("h-4 w-4 mt-0.5 shrink-0", d.accent)} />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>

                    <Button
                      onClick={() => subscribe(tier)}
                      disabled={isCurrent || !!busy}
                      className={cn(
                        "mt-6 w-full font-semibold",
                        tier === "elite" &&
                          "bg-gradient-to-r from-amber-300 to-amber-500 text-black hover:opacity-90",
                      )}
                      variant={tier === "elite" ? "default" : "default"}
                    >
                      {busy === `${tier}-${cycle}` ? "Redirecting…" : ctaLabel}
                    </Button>

                    {cycle === "yearly" && !isCurrent && (
                      <button
                        onClick={() => duitnow(tier)}
                        disabled={!!busy}
                        className="mt-2 w-full text-xs text-muted-foreground hover:text-foreground inline-flex items-center justify-center gap-1.5 py-2 disabled:opacity-50"
                      >
                        <Banknote className="h-3.5 w-3.5" />
                        {busy === `duitnow-${tier}`
                          ? "Submitting…"
                          : "Pay yearly via DuitNow"}
                      </button>
                    )}
                  </div>
                </TiltCard>
              </div>
            );
          })}
        </div>
      </section>

      {/* Deen forever band */}
      <section className="px-6 py-12 bg-black border-y border-amber-400/30">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-amber-300/90 tracking-[0.32em] text-[11px] font-bold uppercase">
            Built on Iman · Driven by Purpose
          </p>
          <h3 className="mt-3 font-display text-2xl md:text-3xl font-bold text-amber-100">
            Deen is free. Forever.
          </h3>
          <p className="mt-3 text-sm md:text-base leading-relaxed text-amber-100/70">
            Every Deen feature — prayer times, Qibla, mosques, morning &amp;
            evening azkar, duas, premium dua audio, prayer-streak insights,
            prayer-aware scheduling — is free for every tier, on every plan,
            always. Membership unlocks sport perks. Worship is never gated.
          </p>
          <p className="mt-3 text-[11px] uppercase tracking-[0.28em] text-amber-300/70">
            Because ILWIR honors its pillars before its product.
          </p>
        </div>
      </section>


      {/* Perk comparison */}
      <section className="px-6 py-12 max-w-3xl mx-auto">
        <Accordion type="single" collapsible>
          <AccordionItem value="perks" className="border-border">
            <AccordionTrigger className="text-base">
              Full perk comparison
            </AccordionTrigger>
            <AccordionContent>
              <div className="grid grid-cols-4 gap-2 text-xs md:text-sm">
                <div className="font-semibold py-2">Perk</div>
                {(["plus", "pro", "elite"] as PaidTier[]).map((t) => (
                  <div key={t} className="font-semibold py-2 text-center">
                    {TIER_LABEL[t]}
                  </div>
                ))}
                {COMPARISON_ROWS.map((row) => (
                  <PerkRow key={row.label} {...row} />
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="faq" className="border-border">
            <AccordionTrigger className="text-base">FAQ</AccordionTrigger>
            <AccordionContent className="space-y-3 text-sm text-muted-foreground">
              <div>
                <strong className="text-foreground">Can I cancel anytime?</strong>{" "}
                Yes — perks remain until the end of your current period.
              </div>
              <div>
                <strong className="text-foreground">DuitNow yearly?</strong> Upload
                your receipt and our team activates your tier within 24h.
              </div>
              <div>
                <strong className="text-foreground">
                  What happens when I downgrade?
                </strong>{" "}
                Perks hide. Your history, sessions, clubs and achievements are
                always kept.
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </section>
    </div>
  );
}

const COMPARISON_ROWS = [
  { label: "Unlimited hosting", plus: true, pro: true, elite: true },
  { label: "Featured session", plus: true, pro: true, elite: true },
  { label: "Top of Sessions", plus: false, pro: true, elite: true },
  { label: "Top of Home", plus: false, pro: false, elite: true },
  { label: "Clubs", plus: "—", pro: "3", elite: "∞" },
  { label: "Store discount", plus: "—", pro: "5%", elite: "10%" },
  { label: "Free shipping", plus: false, pro: false, elite: true },
  { label: "AI insights", plus: false, pro: true, elite: true },
  { label: "Concierge support", plus: false, pro: true, elite: true },
  { label: "Barakah Fund", plus: false, pro: false, elite: true },
] as const;

function PerkRow({
  label,
  plus,
  pro,
  elite,
}: {
  label: string;
  plus: boolean | string;
  pro: boolean | string;
  elite: boolean | string;
}) {
  const cell = (v: boolean | string) =>
    v === true ? (
      <Check className="h-4 w-4 mx-auto text-emerald-400" />
    ) : v === false ? (
      <span className="text-muted-foreground/40">—</span>
    ) : (
      <span>{v}</span>
    );
  return (
    <>
      <div className="py-2 border-t border-border/40">{label}</div>
      <div className="py-2 border-t border-border/40 text-center">{cell(plus)}</div>
      <div className="py-2 border-t border-border/40 text-center">{cell(pro)}</div>
      <div className="py-2 border-t border-border/40 text-center">{cell(elite)}</div>
    </>
  );
}
