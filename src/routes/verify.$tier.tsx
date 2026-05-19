/**
 * /verify/<tier> — verification tier landing. Marketing-grade page for
 * shareable verification links; the in-app verification flow stays
 * behind auth.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { APP_BRAND, shareUrl } from "@/lib/routes";

const TIER_COPY: Record<string, { title: string; tagline: string }> = {
  elite:    { title: "Elite verification",    tagline: "Highest trust tier for hosts and clubs." },
  host:     { title: "Verified host",         tagline: "Confirmed identity, attendance, and conduct." },
  club:     { title: "Verified club",         tagline: "Officially recognized ILWIR community." },
  player:   { title: "Verified player",       tagline: "Identity and reputation confirmed." },
};

export const Route = createFileRoute("/verify/$tier")({
  head: ({ params }) => {
    const meta = TIER_COPY[params.tier] ?? { title: "Verification", tagline: "ILWIR identity & trust system." };
    return {
      meta: [
        { title: `${meta.title} — ${APP_BRAND}` },
        { name: "description", content: meta.tagline },
        { property: "og:title", content: `${meta.title} — ${APP_BRAND}` },
        { property: "og:description", content: meta.tagline },
        { property: "og:url", content: shareUrl.verify(params.tier) },
      ],
      links: [{ rel: "canonical", href: shareUrl.verify(params.tier) }],
    };
  },
  component: VerifyTierPage,
});

function VerifyTierPage() {
  const { tier } = Route.useParams();
  const meta = TIER_COPY[tier] ?? { title: "Verification", tagline: "ILWIR identity & trust system." };
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-sm">
        <BadgeCheck className="mx-auto h-10 w-10 text-emerald-glow" />
        <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">{meta.title}</h1>
        <p className="mt-2 text-sm text-mist">{meta.tagline}</p>
        <Link
          to="/login"
          className="mt-8 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          Sign in to verify
        </Link>
        <p className="mt-6 text-[10px] uppercase tracking-[0.3em] text-mist">No Ego. Just ILWIR.</p>
      </div>
    </div>
  );
}
