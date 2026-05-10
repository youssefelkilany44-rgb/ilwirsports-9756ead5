import { Link } from "@tanstack/react-router";
import { Radar, MapPin } from "lucide-react";

/**
 * "LIVE NEAR YOU" — emerald breathing animation, pulsing dot, light sweep,
 * matte black surface, no glowing borders (per PRD).
 *
 * Tapping opens the top live session's detail page when provided; otherwise
 * falls back to the sessions list filtered to live.
 */
export function LiveNearYou({
  count = 4,
  city = "Kuala Lumpur",
  liveSessionId,
}: {
  count?: number;
  city?: string;
  liveSessionId?: string;
}) {
  const linkProps = liveSessionId
    ? ({ to: "/sessions/$sessionId", params: { sessionId: liveSessionId } } as const)
    : ({ to: "/sessions", search: { filter: "live" } } as const);
  return (
    <Link
      {...(linkProps as any)}
      className="sweep animate-fade-in group relative mx-5 mt-5 block overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-5 shadow-elegant transition hover:border-emerald-core/40"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative grid h-10 w-10 place-items-center rounded-2xl bg-emerald-core/10">
            <Radar className="h-5 w-5 text-emerald-glow" />
            <span className="pulse-ring absolute inset-2 rounded-full" />
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
              Live near you
            </p>
            <p className="font-display text-lg font-bold leading-tight text-pearl">
              {count} sessions starting soon
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] text-mist">
          <MapPin className="h-3 w-3" /> {city} · within 8 km
        </span>
        <span className="rounded-full bg-pearl px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-onyx transition group-hover:bg-emerald-glow">
          Quick join
        </span>
      </div>
    </Link>
  );
}
