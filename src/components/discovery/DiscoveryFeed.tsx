/**
 * DiscoveryFeed — the smart "live around you right now" Home rails.
 *
 * Renders 18 dynamically-built rails returned by getDiscoveryFeed. Each rail
 * is a horizontal carousel of PremiumSessionCards, with header glow and
 * pulsing "live" dot for sections happening within 90 minutes. The feed
 * auto-refreshes every 60s so live counters and "Last spots" rails stay
 * truthful while the user lingers on the screen.
 */
import * as React from "react";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { Compass, MapPin, Sparkles, Flame, Radar } from "lucide-react";
import { getDiscoveryFeed, type DiscoveryFeed } from "@/lib/discovery.functions";
import type { Section, DiscoverySession } from "@/lib/discovery-grouping";
import { useGeoStore } from "@/lib/geo";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { cn } from "@/lib/utils";

const ACCENT: Record<Section["accent"], { dot: string; eyebrow: string; glow: string }> = {
  emerald: { dot: "bg-emerald-glow", eyebrow: "text-emerald-glow", glow: "shadow-[0_0_24px_-6px_oklch(0.82_0.17_156/0.55)]" },
  gold:    { dot: "bg-gold",         eyebrow: "text-gold",         glow: "shadow-[0_0_24px_-6px_oklch(0.86_0.10_84/0.55)]" },
  rose:    { dot: "bg-rose-400",     eyebrow: "text-rose-300",     glow: "shadow-[0_0_24px_-6px_oklch(0.78_0.18_18/0.55)]" },
  violet:  { dot: "bg-violet-400",   eyebrow: "text-violet-300",   glow: "shadow-[0_0_24px_-6px_oklch(0.72_0.18_295/0.55)]" },
  sky:     { dot: "bg-sky-400",      eyebrow: "text-sky-300",      glow: "shadow-[0_0_24px_-6px_oklch(0.78_0.13_225/0.55)]" },
};

export function DiscoveryFeed() {
  const fetchFeed = useServerFn(getDiscoveryFeed);
  const { lat, lng, status, request } = useGeoStore();

  // Ask for location once on mount so the nearby rails light up immediately.
  useEffect(() => {
    if (status === "idle") request();
  }, [status, request]);

  const { data, isLoading } = useQuery<DiscoveryFeed>({
    queryKey: ["discovery-feed", lat?.toFixed(2) ?? "_", lng?.toFixed(2) ?? "_"],
    queryFn: () => fetchFeed({ data: { lat: lat ?? null, lng: lng ?? null } }),
    refetchInterval: 60_000,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });

  if (isLoading && !data) return <DiscoverySkeleton />;
  if (!data || data.sections.length === 0) return null;

  return (
    <div className="mt-6 space-y-7">
      <HeroBand headline={data.headline} totals={data.totals} hasGeo={lat != null} />
      {data.sections.map((section, i) => (
        <SectionRail key={section.id} section={section} index={i} />
      ))}
    </div>
  );
}

function HeroBand({
  headline,
  totals,
  hasGeo,
}: {
  headline: string;
  totals: DiscoveryFeed["totals"];
  hasGeo: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="mx-5 overflow-hidden rounded-3xl border border-emerald-core/30 bg-gradient-onyx p-5 shadow-elegant"
    >
      <div className="flex items-center gap-2.5">
        <div className="relative grid h-9 w-9 place-items-center rounded-2xl bg-emerald-core/15">
          <Radar className="h-4 w-4 text-emerald-glow" />
          {!reduce && <span className="pulse-ring absolute inset-1.5 rounded-full" />}
        </div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
          Live discovery
        </p>
      </div>
      <p className="mt-3 font-display text-[17px] leading-snug text-pearl">{headline}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-[10px] uppercase tracking-[0.2em] text-mist">
        <Stat label="Upcoming" value={totals.upcoming} />
        <Stat label="Tonight" value={totals.tonight} accent="gold" />
        <Stat label="Starting soon" value={totals.starting_soon} accent="rose" pulse />
        {hasGeo && <Stat label="≤5 km" value={totals.nearby_5km} accent="emerald" />}
      </div>
    </motion.div>
  );
}

function Stat({
  label,
  value,
  accent = "emerald",
  pulse,
}: {
  label: string;
  value: number;
  accent?: "emerald" | "gold" | "rose";
  pulse?: boolean;
}) {
  const color =
    accent === "gold" ? "text-gold border-gold/30" : accent === "rose" ? "text-rose-300 border-rose-400/30" : "text-emerald-glow border-emerald-core/30";
  return (
    <span className={cn("flex items-center gap-1.5 rounded-full border bg-card/70 px-2.5 py-1 backdrop-blur", color)}>
      {pulse && value > 0 && (
        <span className="relative inline-block h-1.5 w-1.5">
          <span className="absolute inset-0 rounded-full bg-rose-400" />
          <span className="absolute inset-0 rounded-full bg-rose-400 animate-ping" />
        </span>
      )}
      <span className="font-display text-[12px] font-bold tracking-normal">{value}</span>
      <span>{label}</span>
    </span>
  );
}

function SectionRail({ section, index }: { section: Section; index: number }) {
  const reduce = useReducedMotion();
  const a = ACCENT[section.accent];
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2) }}
    >
      <div className="mx-5 mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em]", a.eyebrow)}>
            {section.live ? (
              <span className="relative inline-block h-1.5 w-1.5">
                <span className={cn("absolute inset-0 rounded-full", a.dot)} />
                {!reduce && <span className={cn("absolute inset-0 rounded-full animate-ping", a.dot)} />}
              </span>
            ) : (
              <span className={cn("inline-block h-1.5 w-1.5 rounded-full", a.dot)} />
            )}
            {section.eyebrow}
          </p>
          <h3 className="mt-1 font-display text-lg font-bold leading-tight text-pearl">
            {section.title}
          </h3>
          {section.subtitle && (
            <p className="mt-0.5 text-[11px] text-mist">{section.subtitle}</p>
          )}
        </div>
        <span className="shrink-0 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
          {section.sessions.length}
        </span>
      </div>

      <div className="flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto px-5 pb-2">
        {section.sessions.map((s) => (
          <CardWrapper key={s.id} session={s} accent={section.accent} live={section.live ?? false} />
        ))}
      </div>
    </motion.section>
  );
}

function CardWrapper({
  session,
  accent,
  live,
}: {
  session: DiscoverySession;
  accent: Section["accent"];
  live: boolean;
}) {
  const tags = session.energy_tags ?? [];
  const reduce = useReducedMotion();
  const cap = session.capacity ?? 0;
  const left = Math.max(0, cap - (session.joined_count ?? 0));
  const showHotGlow = tags.includes("hot") || tags.includes("almost_full") || live;

  return (
    <div className="relative">
      {showHotGlow && !reduce && (
        <motion.span
          aria-hidden
          className={cn(
            "pointer-events-none absolute -inset-1 rounded-[28px] blur-md",
            accent === "rose" ? "bg-rose-500/20" : accent === "gold" ? "bg-gold/15" : "bg-emerald-core/15",
          )}
          animate={{ opacity: [0.35, 0.7, 0.35] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      <div className="relative">
        <PremiumSessionCard
          s={{
            ...(session as any),
            capacity: session.capacity ?? 0,
            joined_count: session.joined_count ?? 0,
            distance_km: session.distance_km ?? null,
            energy: tags.includes("hot") ? "hot" : tags.includes("almost_full") ? "buzzing" : tags.includes("trending") ? "warm" : "quiet",
          }}
          variant="carousel"
        />
        {/* Urgency overlay chips */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-1">
          {tags.includes("starting_soon") && <Chip tone="rose" pulse>Starting soon</Chip>}
          {tags.includes("last_spots") && left > 0 && <Chip tone="rose">{left} left</Chip>}
          {tags.includes("hot") && <Chip tone="gold"><Flame className="h-2.5 w-2.5" /> Hot</Chip>}
          {tags.includes("trending") && <Chip tone="violet"><Sparkles className="h-2.5 w-2.5" /> Trending</Chip>}
        </div>
      </div>
    </div>
  );
}

function Chip({
  tone,
  pulse,
  children,
}: {
  tone: "rose" | "gold" | "violet";
  pulse?: boolean;
  children: React.ReactNode;
}) {
  const cls =
    tone === "rose"
      ? "bg-rose-500/90 text-pearl"
      : tone === "gold"
      ? "bg-gold text-onyx"
      : "bg-violet-500/90 text-pearl";
  return (
    <span
      className={cn(
        "flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] shadow-md",
        cls,
        pulse && "animate-pulse",
      )}
    >
      {children}
    </span>
  );
}

function DiscoverySkeleton() {
  return (
    <div className="mt-6 animate-pulse space-y-6">
      <div className="mx-5 h-28 rounded-3xl border border-border bg-card" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <div className="mx-5 h-4 w-40 rounded bg-graphite" />
          <div className="flex gap-3 px-5">
            {[0, 1, 2].map((j) => (
              <div key={j} className="h-48 w-[280px] shrink-0 rounded-3xl border border-border bg-card" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DiscoveryEmptyHint() {
  return (
    <div className="mx-5 mt-6 rounded-3xl border border-border bg-card p-6 text-center">
      <Compass className="mx-auto h-6 w-6 text-emerald-glow" />
      <p className="mt-2 font-display text-base font-bold text-pearl">No live games yet — be the first.</p>
      <p className="mt-1 text-[12px] text-mist">Host a session and your community will follow.</p>
      <Link
        to="/sessions/new"
        className="mt-4 inline-flex rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
      >
        <MapPin className="mr-1.5 h-3.5 w-3.5" />
        Host a session
      </Link>
    </div>
  );
}
