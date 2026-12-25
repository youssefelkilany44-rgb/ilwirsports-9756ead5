/**
 * PlayerAvatar — universal clickable avatar.
 *
 * - Renders avatar_url via SmartImage (caching + Supabase render transforms)
 * - Falls back to initials
 * - Tap opens the global PlayerQuickSheet
 * - Keyboard accessible (Enter / Space)
 */
import { memo } from "react";
import { SmartImage } from "@/components/SmartImage";
import { cn } from "@/lib/utils";
import { useOpenPlayer } from "./PlayerIdentityProvider";

type Props = {
  userId: string | null | undefined;
  avatarUrl?: string | null;
  displayName?: string | null;
  size?: number;
  className?: string;
  ringClassName?: string;
  /** Disable click-to-open (rare — e.g. system messages). */
  noOpen?: boolean;
  /** Optional badge slot (host crown, online dot, etc). */
  badge?: React.ReactNode;
  /** ISO timestamp of last presence ping — renders live dot if recent. */
  lastSeenAt?: string | null;
  /** Override threshold for "online" dot (ms). Default 5 min. */
  onlineThresholdMs?: number;
  /** Premium ring for membership tier (display-only hint). */
  tier?: "free" | "plus" | "pro" | "elite" | null;
  /** Player level — renders an "LV·N" chip when >= 1 and size >= 56. */
  level?: number | null;
  /** Verified tick overlay (ILWIR verified host / KYC). */
  verified?: boolean;
};

function PlayerAvatarInner({
  userId,
  avatarUrl,
  displayName,
  size = 32,
  className,
  ringClassName,
  noOpen,
  badge,
  lastSeenAt,
  onlineThresholdMs = 5 * 60 * 1000,
  tier,
  level,
  verified,
}: Props) {
  const openPlayer = useOpenPlayer();
  const initial = (displayName?.[0] ?? "?").toUpperCase();
  const clickable = !!userId && !noOpen;
  const diffMs = lastSeenAt ? Date.now() - new Date(lastSeenAt).getTime() : Infinity;
  const isOnline = diffMs < onlineThresholdMs;
  const isActiveToday = !isOnline && diffMs < 24 * 60 * 60 * 1000;

  const handleOpen = (e: React.SyntheticEvent) => {
    if (!clickable) return;
    e.preventDefault();
    e.stopPropagation();
    openPlayer(userId!);
  };

  // Higher-quality render: bump to 2.5x and quality 75 for sharper hosts.
  const renderW = Math.round(size * 2.5);

  const inner = (
    <>
      {avatarUrl ? (
        <SmartImage
          src={avatarUrl}
          alt={displayName ?? ""}
          width={renderW}
          height={renderW}
          quality={75}
          resizeMode="contain"
          loading="lazy"
          className="h-full w-full aspect-square shrink-0 object-cover object-center"
        />
      ) : (
        <span
          className="select-none font-display font-bold text-emerald-glow"
          style={{ fontSize: Math.max(10, Math.round(size * 0.42)) }}
        >
          {initial}
        </span>
      )}
      {badge}
    </>
  );

  const tierRing =
    tier === "elite"
      ? "ring-2 ring-gold shadow-[0_0_0_2px_rgba(0,0,0,0.85),0_0_18px_-2px_rgba(212,175,55,0.55)]"
      : tier === "pro"
        ? "ring-2 ring-emerald-400/80 shadow-[0_0_0_2px_rgba(0,0,0,0.85),0_0_16px_-2px_rgba(52,211,153,0.5)]"
        : tier === "plus"
          ? "ring-2 ring-amber-300/70 shadow-[0_0_0_2px_rgba(0,0,0,0.85),0_0_14px_-2px_rgba(251,191,36,0.45)]"
          : (ringClassName ?? "ring-1 ring-white/10");

  const base = cn(
    "relative grid aspect-square shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-core/15",
    "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx",
    tierRing,
    clickable && "cursor-pointer transition-transform active:scale-95",
    className,
  );

  const dotSize = Math.max(8, Math.round(size * 0.28));
  const presenceDot = isOnline ? (
    <span
      aria-label="Online"
      title="Active recently"
      className="absolute bottom-0 right-0 rounded-full bg-emerald-400 ring-2 ring-onyx"
      style={{ width: dotSize, height: dotSize }}
    />
  ) : isActiveToday ? (
    <span
      aria-label="Active today"
      title="Active today"
      className="absolute bottom-0 right-0 rounded-full bg-gold ring-2 ring-onyx"
      style={{ width: dotSize, height: dotSize }}
    />
  ) : null;

  const showLevel = typeof level === "number" && level >= 1 && size >= 56;
  const showVerified = !!verified && size >= 40;
  const levelChip = showLevel ? (
    <span
      aria-label={`Level ${level}`}
      className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-gold/60 bg-gradient-to-b from-onyx to-onyx/85 px-2 py-[3px] font-display font-bold uppercase tracking-[0.16em] text-gold shadow-[0_2px_10px_rgba(212,175,55,0.35)]"
      style={{ fontSize: Math.max(9, Math.round(size * 0.13)) }}
    >
      LV·{level}
    </span>
  ) : null;

  const verifiedTick = showVerified ? (
    <span
      aria-label="Verified"
      title="Verified"
      className="absolute -top-0.5 -right-0.5 grid place-items-center rounded-full bg-emerald-glow text-onyx ring-2 ring-onyx"
      style={{
        width: Math.max(14, Math.round(size * 0.28)),
        height: Math.max(14, Math.round(size * 0.28)),
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        className="h-2/3 w-2/3"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 12l5 5L20 7" />
      </svg>
    </span>
  ) : null;

  const wrapperStyle = { width: size, height: size } as const;

  if (!clickable) {
    return (
      <span className="relative inline-block" style={wrapperStyle}>
        <span className={base} style={wrapperStyle}>
          {inner}
        </span>
        {presenceDot}
        {verifiedTick}
        {levelChip}
      </span>
    );
  }

  const hitSize = Math.max(size, 44);

  return (
    <span className="relative inline-block" style={wrapperStyle}>
      <button
        type="button"
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") handleOpen(e);
        }}
        aria-label={`Open profile of ${displayName ?? "player"}`}
        className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
        style={{ width: hitSize, height: hitSize }}
      >
        <span className={base} style={wrapperStyle}>
          {inner}
        </span>
      </button>
      {presenceDot}
      {verifiedTick}
      {levelChip}
    </span>
  );
}

export const PlayerAvatar = memo(PlayerAvatarInner);
