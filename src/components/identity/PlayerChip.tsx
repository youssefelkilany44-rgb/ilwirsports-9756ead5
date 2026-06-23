/**
 * PlayerChip — THE universal player render.
 *
 * One canonical primitive composing:
 *   - <AvatarTier />    (tier ring + crown)
 *   - <TierName />      (tier-gradient name + verified tick seam)
 *   - optional @handle subline
 *   - optional right-side meta slot (rank, points, score, role badge…)
 *
 * Replaces every ad-hoc "avatar + name" combo across the app so that any
 * future identity polish (verified ticks, tier visuals, click-to-open
 * PlayerQuickSheet, etc.) propagates everywhere for free.
 *
 * Rules:
 *  - NEVER render an avatar + name pair outside this component.
 *  - `tier` is presentation-only; never gate features on it.
 *  - Click opens PlayerQuickSheet via AvatarTier's existing wiring unless
 *    `noOpen` or an explicit `as="link"` href is provided.
 */
import { Link } from "@tanstack/react-router";
import { AvatarTier, asDisplayTier, type DisplayTier } from "./AvatarTier";
import { TierName } from "./TierName";

export interface PlayerChipProps {
  userId: string | null | undefined;
  displayName: string | null | undefined;
  avatarUrl?: string | null;
  tier?: DisplayTier | string | null;
  handle?: string | null;
  verified?: boolean | null;
  size?: "xs" | "sm" | "md" | "lg" | "hero";
  /** Right-aligned meta (rank, score, points). */
  meta?: React.ReactNode;
  /** Subline below the name. Falls back to handle if not provided. */
  subline?: React.ReactNode;
  /** If provided, wraps in a router Link to this profile path instead of the QuickSheet. */
  href?: string;
  /** Disable PlayerQuickSheet open on avatar tap. */
  noOpen?: boolean;
  className?: string;
}

const AVATAR_PX: Record<NonNullable<PlayerChipProps["size"]>, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 56,
  hero: 88,
};

const NAME_CLS: Record<NonNullable<PlayerChipProps["size"]>, string> = {
  xs: "text-xs",
  sm: "text-sm",
  md: "text-sm",
  lg: "text-base",
  hero: "font-display text-2xl font-bold tracking-tight",
};


export function PlayerChip({
  userId,
  displayName,
  avatarUrl,
  tier,
  handle,
  verified,
  size = "sm",
  meta,
  subline,
  href,
  noOpen,
  className = "",
}: PlayerChipProps) {
  const t = asDisplayTier(tier);
  const sub = subline ?? (handle ? `@${handle}` : null);

  const body = (
    <div className={`flex min-w-0 items-center gap-3 ${className}`}>
      <AvatarTier
        userId={userId}
        avatarUrl={avatarUrl}
        displayName={displayName}
        tier={t}
        size={AVATAR_PX[size]}
        noOpen={noOpen || Boolean(href)}
      />
      <div className="min-w-0 flex-1">
        <TierName
          name={displayName}
          tier={t}
          verified={verified}
          fallbackColor="text-pearl"
          className={`${NAME_CLS[size]} truncate`}
        />
        {sub ? (
          <div className="truncate text-[11px] text-mist">{sub}</div>
        ) : null}
      </div>
      {meta ? <div className="shrink-0 text-right">{meta}</div> : null}
    </div>
  );

  if (href) {
    return (
      <Link to={href} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-core">
        {body}
      </Link>
    );
  }
  return body;
}
