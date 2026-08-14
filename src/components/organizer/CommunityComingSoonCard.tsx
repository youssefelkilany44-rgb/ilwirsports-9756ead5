/**
 * Premium "Coming soon" placeholder shown on public browse paths
 * (e.g. /compete) when the third-party visibility kill-switch is OFF.
 *
 * - Obsidian background, emerald + gold accent particles via CSS.
 * - prefers-reduced-motion safe: static gradient with no animation.
 * - Single CTA → /become-organizer.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function CommunityComingSoonCard() {
  const reduced = useMotionPreference();

  return (
    <section
      aria-label="Community competitions coming soon"
      className="relative isolate overflow-hidden rounded-3xl border border-gold/30 bg-[#0a0a0c] p-6 sm:p-8 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]"
    >
      {/* Ambient gradient */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "radial-gradient(120% 80% at 20% 10%, rgba(16,185,129,0.18), transparent 60%), radial-gradient(120% 80% at 90% 90%, rgba(212,175,55,0.18), transparent 60%)",
        }}
      />

      {!reduced && (
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-70">
          <span className="absolute left-[12%] top-[28%] h-1 w-1 rounded-full bg-emerald-glow shadow-[0_0_18px_4px_rgba(16,185,129,0.55)]" />
          <span className="absolute left-[72%] top-[18%] h-[3px] w-[3px] rounded-full bg-gold shadow-[0_0_18px_4px_rgba(212,175,55,0.55)]" />
          <span className="absolute left-[40%] top-[78%] h-1 w-1 rounded-full bg-gold shadow-[0_0_18px_4px_rgba(212,175,55,0.45)]" />
          <span className="absolute left-[85%] top-[62%] h-[2px] w-[2px] rounded-full bg-emerald-glow shadow-[0_0_18px_4px_rgba(16,185,129,0.55)]" />
        </div>
      )}

      <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.32em] text-emerald-glow">
        <DiamondIcon className="h-3.5 w-3.5" aria-hidden />
        Coming soon
      </div>

      <h2 className="mt-3 font-display text-2xl sm:text-3xl font-bold leading-tight text-gold">
        Community competitions — coming soon.
      </h2>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-mist">
        ILWIR is curating the first wave of community organizers. Be the first when we go live.
      </p>

      <div className="mt-6">
        <Link
          to="/become-organizer"
          className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold transition-colors hover:bg-gold/20"
        >
          Become an organizer
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
