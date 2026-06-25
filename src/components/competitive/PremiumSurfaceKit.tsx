/**
 * PremiumSurfaceKit — shared premium primitives for public competitive
 * surfaces (compete hub, leagues index/detail, flex match detail, register).
 *
 * Obsidian / emerald / gold "Forged Ascension" language. Reduced-motion
 * safe: every animated element is gated on motion-safe:.
 */
import * as React from "react";

export function CompetitiveHero({
  eyebrow,
  title,
  subtitle,
  rightSlot,
  tone = "emerald",
}: {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  rightSlot?: React.ReactNode;
  tone?: "emerald" | "gold";
}) {
  const accent =
    tone === "gold"
      ? "from-gold/20 via-transparent to-transparent"
      : "from-emerald-500/15 via-transparent to-transparent";
  const eyebrowColor = tone === "gold" ? "text-gold" : "text-emerald-glow";
  return (
    <section
      aria-labelledby="comp-hero-title"
      className="relative mx-4 mt-4 overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-br from-[#0a0f0d] via-[#0d1410] to-[#080d0b] p-5 shadow-[0_8px_40px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.04)]"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-gradient-to-br ${accent} blur-3xl`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={`text-[10px] font-bold uppercase tracking-[0.32em] ${eyebrowColor}`}
          >
            {eyebrow}
          </p>
          <h1
            id="comp-hero-title"
            className="mt-1 font-display text-[22px] font-extrabold leading-tight text-pearl"
          >
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 text-[12px] leading-relaxed text-mist">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </section>
  );
}

export function PremiumCard({
  children,
  className = "",
  tone = "default",
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "default" | "elite" | "warning";
  as?: React.ElementType;
} & Omit<React.HTMLAttributes<HTMLElement>, "className">) {
  const toneCls =
    tone === "elite"
      ? "border-gold/30 bg-gradient-to-br from-[#13110a] to-[#0a0805] shadow-[0_4px_24px_rgba(212,175,55,0.08),inset_0_1px_0_rgba(212,175,55,0.1)]"
      : tone === "warning"
        ? "border-amber-500/30 bg-amber-500/[0.04] shadow-[0_4px_18px_rgba(251,191,36,0.06)]"
        : "border-white/10 bg-gradient-to-br from-[#0c100e] to-[#080b09] shadow-[0_4px_22px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.03)]";
  return (
    <Tag className={`rounded-2xl border ${toneCls} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function StatPip({
  label,
  value,
  tone = "emerald",
}: {
  label: string;
  value: React.ReactNode;
  tone?: "emerald" | "gold" | "mist";
}) {
  const cls =
    tone === "gold"
      ? "border-gold/30 bg-gold/10 text-gold"
      : tone === "mist"
        ? "border-white/10 bg-white/[0.04] text-mist"
        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  return (
    <div
      role="status"
      className={`flex min-w-[68px] flex-col items-center justify-center rounded-2xl border ${cls} px-3 py-2`}
    >
      <div className="font-display text-lg font-extrabold leading-none tabular-nums">
        {value}
      </div>
      <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.18em] opacity-80">
        {label}
      </div>
    </div>
  );
}

export function PremiumSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02] ${className}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/5 to-transparent motion-safe:animate-[ilwir-premium-shimmer_1.8s_ease-in-out_infinite] motion-reduce:hidden"
      />
    </div>
  );
}

export function FivePillarsFooter() {
  return (
    <p className="mt-8 mb-2 text-center text-[10px] font-bold uppercase tracking-[0.22em] text-mist/40">
      Iman · Leadership · Workrate · Ikhlas · Respect
    </p>
  );
}
