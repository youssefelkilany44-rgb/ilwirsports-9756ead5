/**
 * EliteIdentityCard — luxury "elite athlete access card" surface.
 *
 * Static-premium per ILWIR motion policy: gold + emerald metallic gradients,
 * brushed-metal noise overlay, corner notches, embossed serial. One-shot
 * shimmer sweep on mount (gated on reduced-motion) — no infinite loops.
 *
 * Used as the header of PlayerQuickSheet and the hero of /u/$handle.
 */
import { memo, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Crown, ShieldCheck, Flame, Award, MapPin, Calendar, Lock, Expand, X } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { AthleteRadar } from "@/components/profile/AthleteRadar";
import { ReputationRadarHero } from "@/components/profile/ReputationRadarHero";
import { cn } from "@/lib/utils";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { TIER_VISUALS, type MembershipTier } from "@/lib/membership-perks";
import { TIER_THEME } from "@/lib/tier-theme";
import { TierName } from "@/components/identity/TierName";

export type EliteCardStats = {
  sessions_joined: number;
  sessions_hosted: number;
  attendance_rate?: number | null; // 0-100
  streak?: number | null;
};

export type EliteCardSport = {
  name: string;
  skill_level: "beginner" | "intermediate" | "advanced" | "pro" | string;
  positions?: string[] | null;
};

export type EliteCardRadar =
  | {
      public: true;
      stats: Array<{ key: "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM"; value: number }>;
      ovr?: number;
      tier?: { label: string; tone: "gold" | "emerald" | "mist" };
      isSelf?: boolean;
    }
  | { public: false }
  | null;

type Props = {
  name: string;
  handle: string;
  avatarUrl?: string | null;
  city?: string | null;
  memberYear?: number | null;
  lastSeenAt?: string | null;
  topSport?: EliteCardSport | null;
  stats?: EliteCardStats;
  variant?: "sheet" | "full";
  /** Membership tier. Null means the membership read is unavailable. */
  tier?: MembershipTier | null;
  /** Reputation radar to render inside the hero. null = loading, .public=false = locked placeholder. */
  reputation?: EliteCardRadar;
  className?: string;
};

const SKILL_RING: Record<string, string> = {
  beginner: "text-mist",
  intermediate: "text-emerald-glow",
  advanced: "text-gold",
  pro: "text-gold",
};

function pickBadge(stats?: EliteCardStats): { label: string; icon: React.ReactNode } {
  const s = stats ?? { sessions_joined: 0, sessions_hosted: 0 };
  if (s.sessions_hosted >= 5) return { label: "Elite Host", icon: <Crown className="h-3 w-3" /> };
  if ((s.attendance_rate ?? 0) >= 90 && s.sessions_joined >= 6)
    return { label: "Iron Attendance", icon: <ShieldCheck className="h-3 w-3" /> };
  if ((s.streak ?? 0) >= 3) return { label: "On Streak", icon: <Flame className="h-3 w-3" /> };
  if (s.sessions_joined >= 20)
    return { label: "Consistent Player", icon: <Award className="h-3 w-3" /> };
  return { label: "Verified Athlete", icon: <ShieldCheck className="h-3 w-3" /> };
}

function presence(lastSeenAt?: string | null) {
  if (!lastSeenAt) return null;
  const diff = Date.now() - new Date(lastSeenAt).getTime();
  if (diff < 5 * 60 * 1000) return { label: "Online now", tone: "bg-emerald-glow" };
  if (diff < 24 * 60 * 60 * 1000) return { label: "Active today", tone: "bg-gold" };
  return null;
}

function EliteIdentityCardInner({
  name,
  handle,
  avatarUrl,
  city,
  memberYear,
  lastSeenAt,
  topSport,
  stats,
  variant = "sheet",
  tier: tierProp = null,
  reputation,
  className,
}: Props) {
  const { reduced } = useMotionPreference();
  const hasMembershipTier = tierProp !== null && tierProp !== undefined;
  const tier = tierProp ?? "free";
  const initial = (name?.[0] ?? "?").toUpperCase();
  const badge = useMemo(() => pickBadge(stats), [stats]);
  const live = presence(lastSeenAt);
  const isFull = variant === "full";
  const avatarSize = isFull ? 112 : 92;
  const skillTone = topSport
    ? (SKILL_RING[topSport.skill_level] ?? SKILL_RING.beginner)
    : "text-mist";
  // 6-char "serial" derived from handle for that elite-card look
  const serial = (handle || "ILWIR")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 6)
    .padEnd(6, "0");
  const visuals = TIER_VISUALS[tier] ?? TIER_VISUALS.free;

  return (
    <div
      className={cn(
        "elite-card relative isolate overflow-hidden",
        isFull ? "rounded-[28px]" : "rounded-3xl",
        hasMembershipTier && tier === "elite" && "ring-2 ring-gold/60",
        className,
      )}
      data-tier={hasMembershipTier ? tier : "unknown"}
      style={{
        background: visuals.frame,
        padding: 1.5,
      }}
    >
      {/* Inner card body */}
      <div
        className="relative overflow-hidden rounded-[inherit] px-5 py-5"
        style={{
          background:
            // Tier tint layered ON TOP of the deep brushed-metal base.
            (visuals.innerTint ? `${visuals.innerTint},` : "") +
            "radial-gradient(120% 80% at 100% 0%, oklch(0.78 0.12 82 / 0.16), transparent 55%)," +
            "radial-gradient(120% 80% at 0% 100%, oklch(0.42 0.12 160 / 0.22), transparent 55%)," +
            "linear-gradient(160deg, oklch(0.16 0.01 160) 0%, oklch(0.10 0 0) 60%, oklch(0.13 0.01 82) 100%)",
        }}
      >
        {/* Static brushed-metal noise overlay (SVG fractal) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.08] mix-blend-overlay"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 0.92  0 0 0 0 0.6  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
          }}
        />

        {/* Corner notches — static gold L-marks */}
        <CornerNotch className="left-2 top-2" rotate={0} />
        <CornerNotch className="right-2 top-2" rotate={90} />
        <CornerNotch className="left-2 bottom-2" rotate={-90} />
        <CornerNotch className="right-2 bottom-2" rotate={180} />

        {/* One-shot shimmer sweep — allowed by motion policy (mount-only) */}
        {!reduced && (
          <motion.div
            aria-hidden
            initial={{ x: "-130%", opacity: 0 }}
            animate={{ x: "130%", opacity: [0, 0.55, 0] }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 skew-x-[-18deg]"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, oklch(0.92 0.08 84 / 0.35) 45%, oklch(0.97 0.005 90 / 0.55) 50%, oklch(0.92 0.08 84 / 0.35) 55%, transparent 100%)",
              mixBlendMode: "screen",
            }}
          />
        )}

        {/* Top strip: brand + serial */}
        <div className="relative mb-4 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="grid h-4 w-4 rotate-45 place-items-center bg-gradient-to-br from-gold-soft to-gold"
              aria-hidden
            />
            <span className="font-display text-[10px] font-black uppercase tracking-[0.32em] text-gold">
              ILWIR ·{" "}
              {hasMembershipTier ? TIER_THEME[tier].label.toUpperCase() : "MEMBERSHIP UNAVAILABLE"}
            </span>
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist/80">
            #{serial}
          </span>
        </div>

        {/* Main row: avatar + identity + reputation radar (stacks on mobile) */}
        <div
          className={cn(
            "relative grid items-start gap-4",
            "grid-cols-[auto_minmax(0,1fr)]",
            reputation && "sm:grid-cols-[auto_minmax(0,1fr)_auto]",
          )}
        >
          {/* Avatar with animated tier ring (spin / sheen / aurora per tier) */}
          {(() => {
            const tt = TIER_THEME[tier];
            const ringSpin = tt.sheen === "spin" || tt.sheen === "aurora";
            const sheenSweep = tt.sheen === "sweep";
            const ringAnim = tt.sheen !== "none";
            return (
              <div
                className="relative shrink-0 rounded-full"
                style={{ width: avatarSize, height: avatarSize }}
              >
                <div
                  aria-hidden
                  className={cn(
                    "absolute inset-0 rounded-full",
                    ringSpin && !reduced && "eic-ring-spin",
                  )}
                  style={{
                    background: tt.ringGradient,
                    boxShadow: `0 0 0 1px ${tt.glow}, 0 14px 38px -16px ${tt.glow}`,
                  }}
                />
                {sheenSweep && !reduced && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                  >
                    <div
                      className="absolute inset-0 eic-ring-sheen"
                      style={{
                        background:
                          "linear-gradient(115deg, transparent 38%, rgba(255,255,255,0.55) 50%, transparent 62%)",
                        mixBlendMode: "overlay",
                      }}
                    />
                  </div>
                )}
                <div
                  className="absolute rounded-full"
                  style={{ inset: 2, background: "oklch(0.10 0 0)" }}
                >
                  <div className="relative grid h-full w-full place-items-center overflow-hidden rounded-full bg-onyx">
                    {avatarUrl ? (
                      <SmartImage
                        src={avatarUrl}
                        alt={name}
                        width={avatarSize * 2}
                        height={avatarSize * 2}
                        quality={85}
                        className="h-full w-full object-cover"
                        style={{ objectPosition: "50% 25%" }}
                      />
                    ) : (
                      <span
                        className="font-display font-black text-emerald-glow"
                        style={{ fontSize: Math.round(avatarSize * 0.42) }}
                      >
                        {initial}
                      </span>
                    )}
                    {/* Subtle glass highlight on avatar */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        background:
                          "linear-gradient(160deg, oklch(1 0 0 / 0.18) 0%, transparent 35%, transparent 65%, oklch(0 0 0 / 0.25) 100%)",
                      }}
                    />
                  </div>
                </div>
                {hasMembershipTier && tier === "elite" && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 -translate-x-1/2 select-none leading-none"
                    style={{
                      top: -Math.max(10, Math.round(avatarSize * 0.3)),
                      fontSize: Math.max(16, Math.round(avatarSize * 0.36)),
                      filter:
                        "drop-shadow(0 2px 3px rgba(0,0,0,0.55)) drop-shadow(0 0 6px rgba(255,210,90,0.75))",
                    }}
                  >
                    👑
                  </span>
                )}
                {ringAnim && (
                  <style>{`
                    @keyframes eic-ring-spin { to { transform: rotate(360deg); } }
                    @keyframes eic-ring-sheen {
                      0% { transform: translateX(-130%); }
                      60% { transform: translateX(130%); }
                      100% { transform: translateX(130%); }
                    }
                    .eic-ring-spin { animation: eic-ring-spin 3s linear infinite; will-change: transform; }
                    .eic-ring-sheen { animation: eic-ring-sheen 2.6s ease-in-out infinite; will-change: transform; }
                    @media (prefers-reduced-motion: reduce) {
                      .eic-ring-spin, .eic-ring-sheen { animation: none !important; }
                    }
                  `}</style>
                )}
                {live && (
                  <span
                    aria-label={live.label}
                    title={live.label}
                    className={cn(
                      "absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full ring-2 ring-onyx",
                      live.tone,
                    )}
                  />
                )}
              </div>
            );
          })()}

          {/* Identity */}
          <div className="min-w-0 pt-1">
            <h2
              className={cn(
                "truncate font-display font-black leading-tight",
                (!hasMembershipTier || tier === "free") && "text-pearl",
                isFull ? "text-[22px] sm:text-[26px]" : "text-[18px] sm:text-[20px]",
              )}
              style={{
                textShadow: "0 1px 0 oklch(0 0 0 / 0.6)",
              }}
            >
              <TierName
                name={name}
                tier={hasMembershipTier ? tier : null}
                fallbackColor="text-pearl"
              />
            </h2>
            <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-gold/85">
              @{handle}
            </p>

            {/* Elite badge */}
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gradient-to-r from-gold/15 via-gold/5 to-emerald-core/15 px-2.5 py-1">
              <span className="text-gold">{badge.icon}</span>
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                {badge.label}
              </span>
            </div>
          </div>

          {/* Reputation radar — full-width on mobile (stacks below), sized inline on sm+ */}
          {reputation && (
            <div className="col-span-2 mt-1 flex justify-center sm:col-span-1 sm:mt-0 sm:justify-end">
              <ReputationSlot data={reputation} name={name} />
            </div>
          )}
        </div>

        {/* Meta row */}
        <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-pearl/75">
          {city && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-emerald-glow" />
              {city}
            </span>
          )}
          {memberYear && (
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3 text-gold" />
              Since {memberYear}
            </span>
          )}
          {live && (
            <span className={cn("inline-flex items-center gap-1.5 text-emerald-glow")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", live.tone)} />
              {live.label}
            </span>
          )}
        </div>

        {/* Bottom strip: sport identity + stats */}
        <div className="relative mt-4 flex items-stretch gap-2 border-t border-gold/15 pt-3">
          {topSport && (
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-emerald-core/25 bg-emerald-core/[0.08] px-3 py-2">
              <div
                className={cn(
                  "font-display text-[10px] font-bold uppercase tracking-[0.22em]",
                  skillTone,
                )}
              >
                {topSport.skill_level}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-[13px] font-black uppercase tracking-[0.06em] text-pearl">
                  {topSport.name}
                </p>
                {topSport.positions?.length ? (
                  <p className="truncate font-mono text-[9px] uppercase tracking-[0.2em] text-mist">
                    {topSport.positions.slice(0, 2).join(" · ")}
                  </p>
                ) : null}
              </div>
            </div>
          )}
          {stats && (
            <div className="flex shrink-0 items-center gap-3 rounded-xl border border-gold/25 bg-gold/[0.06] px-3 py-2">
              <MiniStat label="JOIN" value={stats.sessions_joined} />
              <span className="h-6 w-px bg-gold/20" aria-hidden />
              <MiniStat label="HOST" value={stats.sessions_hosted} tone="gold" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone = "emerald",
}: {
  label: string;
  value: number | string;
  tone?: "emerald" | "gold";
}) {
  return (
    <div className="text-center">
      <p
        className={cn(
          "font-display text-base font-black leading-none",
          tone === "gold" ? "text-gold" : "text-emerald-glow",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.22em] text-mist">{label}</p>
    </div>
  );
}

function ReputationSlot({ data, name }: { data: NonNullable<EliteCardRadar>; name: string }) {
  const [open, setOpen] = useState(false);
  if (data.public === false) {
    return (
      <div className="grid w-full max-w-[180px] place-items-center rounded-2xl border border-gold/20 bg-background/30 px-3 py-3 text-center sm:w-[140px]">
        <Lock className="h-4 w-4 text-gold/70" />
        <p className="mt-1 font-display text-[9px] font-bold uppercase tracking-[0.22em] text-gold/80">
          Private
        </p>
        <p className="mt-0.5 text-[10px] leading-snug text-mist">Reputation hidden</p>
      </div>
    );
  }
  if (typeof data.ovr !== "number" || !data.tier) return null;
  const stats = data.stats as Array<{ key: string; value: number }>;
  const ovr = data.ovr;
  const tier = data.tier;
  const toneText =
    tier.tone === "gold"
      ? "text-gold"
      : tier.tone === "emerald"
        ? "text-emerald-glow"
        : "text-mist";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Expand reputation radar"
        className="group relative flex w-full max-w-[240px] flex-col items-center rounded-2xl border border-gold/25 bg-background/30 px-2.5 py-2 transition active:scale-[0.98] sm:w-[200px]"
        style={{
          background:
            "radial-gradient(120% 70% at 50% 0%, oklch(0.78 0.17 156 / 0.10), transparent 60%), oklch(0.13 0.02 160 / 0.55)",
        }}
      >
        <div className="flex w-full items-center justify-between px-1">
          <p className="font-display text-[9px] font-bold uppercase tracking-[0.28em] text-gold">
            Reputation
          </p>
          <Expand className="h-3 w-3 text-gold/70 opacity-80 group-hover:opacity-100" />
        </div>
        <div className="relative grid place-items-center">
          <AthleteRadar stats={data.stats as any} size={150} />
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center">
              <p className="font-mono text-[8px] uppercase tracking-[0.28em] text-mist">OVR</p>
              <p
                className="font-display text-[30px] font-black leading-none text-gold"
                style={{ textShadow: "0 0 16px oklch(0.78 0.17 156 / 0.55)" }}
              >
                {ovr}
              </p>
              <span
                className={cn(
                  "mt-0.5 font-display text-[8px] font-bold uppercase tracking-[0.22em]",
                  toneText,
                )}
              >
                {tier.label}
              </span>
            </div>
          </div>
        </div>
        <div className="mt-1 grid w-full grid-cols-3 gap-1">
          {stats.map((s) => (
            <div
              key={s.key}
              className="rounded-md border border-border/60 bg-card/40 px-1 py-1 text-center"
            >
              <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-mist leading-none">
                {s.key}
              </p>
              <p
                className={cn(
                  "mt-0.5 font-display text-[13px] font-black leading-none",
                  s.value >= 75 ? "text-gold" : s.value >= 50 ? "text-emerald-glow" : "text-pearl",
                )}
              >
                {s.value}
              </p>
            </div>
          ))}
        </div>
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reputation radar"
          className="fixed inset-0 z-[70] flex items-start justify-center overscroll-contain"
        >
          <button
            type="button"
            aria-label="Close reputation radar"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-onyx/85 backdrop-blur-md animate-fade-in"
          />
          <div className="relative z-[1] mt-[max(env(safe-area-inset-top),12px)] mb-[max(env(safe-area-inset-bottom),12px)] flex max-h-[calc(100dvh-24px)] w-full max-w-md flex-col px-4 animate-scale-in">
            <div className="relative flex-1 overflow-y-auto overscroll-contain rounded-3xl">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="sticky top-2 z-10 ml-auto grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-background/90 text-mist shadow-lg backdrop-blur hover:text-pearl"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="pt-2">
                <ReputationRadarHero
                  stats={data.stats as any}
                  ovr={data.ovr}
                  tier={data.tier}
                  title="Reputation"
                  subtitle="Tap any stat"
                  isSelf={data.isSelf ?? true}
                  playerName={name}
                />
              </div>
              <div className="h-6" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CornerNotch({ className, rotate }: { className: string; rotate: number }) {
  return (
    <span
      aria-hidden
      className={cn("pointer-events-none absolute h-3 w-3", className)}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      <span
        className="absolute left-0 top-0 h-[1.5px] w-3"
        style={{
          background: "linear-gradient(90deg, oklch(0.86 0.08 84 / 0.9), transparent)",
        }}
      />
      <span
        className="absolute left-0 top-0 h-3 w-[1.5px]"
        style={{
          background: "linear-gradient(180deg, oklch(0.86 0.08 84 / 0.9), transparent)",
        }}
      />
    </span>
  );
}

export const EliteIdentityCard = memo(EliteIdentityCardInner);
