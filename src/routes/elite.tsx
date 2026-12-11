/**
 * /elite — premium membership teaser. Cinematic AMOLED landing.
 *
 * Lives outside auth so the URL is shareable as a marketing destination.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Crown } from "lucide-react";
import { APP_BRAND, shareUrl } from "@/lib/routes";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/elite")({
  head: () => ({
    meta: [
      { title: `Elite — ${APP_BRAND}` },
      { name: "robots", content: "noindex, follow" },
      {
        name: "description",
        content: "ILWIR Elite — a premium, invite-only tier for serious players.",
      },
      { property: "og:title", content: `ILWIR Elite — ${APP_BRAND}` },
      { property: "og:description", content: "Premium. Prayer-aware. Invite-only." },
      { property: "og:url", content: shareUrl.elite() },
    ],
    links: [{ rel: "canonical", href: shareUrl.elite() }],
  }),
  component: ElitePage,
});

function ElitePage() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 10%, oklch(0.78 0.15 92 / 0.18), transparent 70%)," +
            "radial-gradient(60% 50% at 50% 90%, oklch(0.42 0.12 160 / 0.22), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <Crown className="h-10 w-10 text-gold" />
        <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-5xl font-bold text-pearl">Elite</h1>
        <p className="mt-3 max-w-xs text-sm text-mist">
          A higher tier for ILWIR's most consistent players. Private sessions, verified hosts, and
          Locker perks that apply themselves.
        </p>
        <div className="mt-8 grid w-full grid-cols-1 gap-2 text-left text-[12px]">
          {[
            "Priority access to private leagues",
            "Verified host badge & extended hosting limits",
            "Curated Deen + community drops",
            "Premium customer care",
          ].map((line) => (
            <div
              key={line}
              className="flex items-start gap-2 rounded-2xl border border-gold/20 bg-card/40 px-4 py-3 text-pearl backdrop-blur-xl"
            >
              <DiamondIcon className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
              <span>{line}</span>
            </div>
          ))}
        </div>
        <Link
          to="/login"
          className="mt-10 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-gold to-emerald-glow px-8 py-3.5 font-display text-xs font-bold uppercase tracking-[0.25em] text-background shadow-[0_20px_40px_-15px_oklch(0.78_0.15_92/0.5)]"
        >
          Request Elite
        </Link>
        <p className="mt-6 text-[10px] uppercase tracking-[0.3em] text-mist">No Ego. Just ILWIR.</p>
      </main>
    </div>
  );
}
