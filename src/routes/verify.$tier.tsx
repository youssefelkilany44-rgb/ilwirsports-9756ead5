/**
 * Public "I'm Elite" verification / share page. Read-only.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Crown, Zap } from "lucide-react";
import { TIER_LABEL } from "@/lib/membership-perks";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const VALID = new Set(["plus", "pro", "elite"]);

export const Route = createFileRoute("/verify/$tier")({
  beforeLoad: ({ params }) => {
    if (!VALID.has(params.tier)) throw notFound();
  },
  head: ({ params }) => {
    const t = params.tier as "plus" | "pro" | "elite";
    const label = TIER_LABEL[t];
    return {
      meta: [
        { title: `Verified ${label} — ILWIR` },
        { name: "description", content: `An ILWIR ${label} member.` },
        { property: "og:title", content: `Verified ${label} — ILWIR` },
        { property: "og:description", content: `An ILWIR ${label} member.` },
      ],
    };
  },
  component: VerifyTier,
});

function VerifyTier() {
  const { tier } = Route.useParams();
  const t = tier as "plus" | "pro" | "elite";
  const Icon = t === "elite" ? Crown : t === "pro" ? Zap : DiamondIcon;
  const ring =
    t === "elite"
      ? "ring-amber-300/60 shadow-[0_0_120px_-10px_oklch(0.92_0.16_84/0.7)]"
      : t === "pro"
        ? "ring-amber-200/40 shadow-[0_0_80px_-15px_oklch(0.78_0.17_156/0.55)]"
        : "ring-emerald-300/40 shadow-[0_0_60px_-15px_oklch(0.78_0.17_156/0.35)]";
  return (
    <div className="min-h-screen bg-black text-foreground flex items-center justify-center px-6">
      <div className={`max-w-md w-full text-center rounded-3xl bg-card/90 p-10 ring-1 ${ring}`}>
        <div
          aria-hidden
          className={
            "mx-auto mb-4 grid h-20 w-20 place-items-center rounded-3xl border " +
            (t === "elite"
              ? "border-gold/40 bg-gold/10"
              : t === "pro"
                ? "border-gold-soft/30 bg-gold-soft/10"
                : "border-emerald-core/40 bg-emerald-core/10")
          }
        >
          <Icon
            className={
              "h-10 w-10 " + (t === "plus" ? "text-emerald-glow" : "text-gold")
            }
            strokeWidth={1.6}
          />
        </div>
        <div className="inline-flex items-center gap-2 rounded-full bg-foreground/10 px-3 py-1 text-xs tracking-widest">
          <Icon className="h-3.5 w-3.5" /> VERIFIED · {TIER_LABEL[t].toUpperCase()}
        </div>
        <h1 className="mt-6 text-3xl font-bold tracking-tight">An ILWIR {TIER_LABEL[t]} member.</h1>
        <p className="mt-2 text-muted-foreground italic">No ego. Just ILWIR.</p>
        <Link
          to="/membership"
          hash={t}
          className="mt-8 inline-block rounded-full bg-foreground text-background px-5 py-2 text-sm font-semibold"
        >
          Join the {TIER_LABEL[t]} circle
        </Link>
      </div>
    </div>
  );
}
