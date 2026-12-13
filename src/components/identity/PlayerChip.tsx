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
 *
 * Documented exceptions (bespoke layouts that intentionally keep raw
 * AvatarTier + TierName primitives — do NOT migrate without first extending
 * PlayerChip with a stacked/split-slot API):
 *  1. src/components/chat/ChatBubble.tsx
 *     - Reason: fixed w-9 avatar gutter beside a bubble column, with a
 *       per-user `userColor()` name line rendered above the bubble. The
 *       chip's single-row layout would collapse the bubble column.
 *  2. src/components/home/HomeTopMoversRail.tsx (MoverCard)
 *     - Reason: vertical 160px card with avatar on top and centered
 *       name/rank/XP stack below. The chip is a horizontal flex row on
 *       the wrong axis.
 *  3. src/components/social/PeopleYouMightKnowRail.tsx
 *     - Reason: vertical 148px suggestion card with avatar + name + reason
 *       + Connect CTA stack, and the avatar surfaces a presence dot via
 *       PlayerAvatar's `lastSeenAt` prop which AvatarTier/PlayerChip do
 *       not propagate. Migrating would drop the presence affordance.
 *  4. src/components/sessions/SessionInvitesSection.tsx (invite tile)
 *     - Reason: invite tiles render a 36px avatar with a `rounded-xl`
 *       (square-ish) silhouette to match adjacent Link2/User tiles in the
 *       same row. PlayerChip's AvatarTier is a fixed circular ring and
 *       does not accept a className override for shape.
 *  5. src/routes/membership.tsx (tier-preview card)
 *     - Reason: bespoke "You as this tier" preview forces a card-specific
 *       tier (not the viewer's real tier) and renders a centered tier-
 *       gradient name in a fixed 104px column with custom typography.
 *       Stacked PlayerChip would not honor the per-card tier preview.
 *  6. src/routes/_tabs.chats.tsx (thread row)
 *     - Reason: DM/group split (group uses Avatar fallback initials, not
 *       AvatarTier), archived `opacity-60 grayscale` wrapper, and an
 *       inline name line with badge chips + LifecycleChip after the name.
 *  7. src/routes/dm.$userId.tsx (DM header)
 *     - Reason: header overlays a presence dot on the avatar and shows a
 *       multi-state subline (typing… / Online now / Direct message); the
 *       presence dot uses `lastSeenAt` which PlayerChip does not propagate.
 *  8. src/routes/sessions_.$sessionId.dm.$participantUserId.tsx (header)
 *     - Reason: header injects `<PeerMutualChip />` inline next to the
 *       name and a host-context subline; PlayerChip has no slot for an
 *       inline chip between name and verified seam.
 *  9. src/routes/sessions_.$sessionId.chat.tsx (roster strip)
 *     - Reason: 28px roster avatars rely on PlayerAvatar's `ringClassName`
 *       (host gold ring vs member ring) and `badge` (Crown overlay) props
 *       that AvatarTier/PlayerChip do not expose.
 * 10. src/components/leagues/flex/* and src/routes/{flexmatch,leagues.$leagueId}
 *     - Reason: bespoke league surfaces — standings table cells with rank
 *       columns + captain rings, activity-feed dual-avatar rows, playoff
 *       bracket nodes, and head-to-head match cards. Each composes
 *       AvatarTier inside table/grid cells with adjacent rank, rating, and
 *       score chips that PlayerChip's row/stacked layouts would break.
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
  verifiedTrigger?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "hero";
  /** Right-aligned meta (rank, score, points). */
  meta?: React.ReactNode;
  /** Subline below the name. Falls back to handle if not provided. */
  subline?: React.ReactNode;
  /** If provided, wraps in a router Link to this profile path instead of the QuickSheet. */
  href?: string;
  /** Disable PlayerQuickSheet open on avatar tap. */
  noOpen?: boolean;
  /**
   * Axis of composition. `row` (default) = avatar | name | meta horizontally.
   * `stacked` = avatar on top, name centered below, meta below name. Use
   * `stacked` for vertical cards (e.g. rail cards). Bespoke layouts with
   * extra elements between avatar and name (ChatBubble bubble column,
   * MoverCard rank chip) remain documented exceptions.
   */
  layout?: "row" | "stacked";
  /**
   * Render only part of the chip. `full` (default) renders avatar + name.
   * `avatar` renders only the AvatarTier (still tier-ringed + tap-to-open).
   * `name` renders only the TierName line (with verified seam).
   */
  slot?: "full" | "avatar" | "name";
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
  verifiedTrigger,
  size = "sm",
  meta,
  subline,
  href,
  noOpen,
  layout = "row",
  slot = "full",
  className = "",
}: PlayerChipProps) {
  const t = asDisplayTier(tier);
  const sub = subline ?? (handle ? `@${handle}` : null);

  const avatarEl = (
    <AvatarTier
      userId={userId}
      avatarUrl={avatarUrl}
      displayName={displayName}
      tier={t}
      size={AVATAR_PX[size]}
      noOpen={noOpen || Boolean(href)}
    />
  );

  const nameEl = (
    <TierName
      name={displayName}
      tier={t}
      verified={verified}
      verifiedTrigger={verifiedTrigger}
      fallbackColor="text-pearl"
      className={`${NAME_CLS[size]} truncate`}
    />
  );

  let body: React.ReactNode;

  if (slot === "avatar") {
    body = <div className={className}>{avatarEl}</div>;
  } else if (slot === "name") {
    body = <div className={`min-w-0 ${className}`}>{nameEl}</div>;
  } else if (layout === "stacked") {
    body = (
      <div className={`flex min-w-0 flex-col items-center gap-2 text-center ${className}`}>
        {avatarEl}
        <div className="min-w-0">
          {nameEl}
          {sub ? <div className="truncate text-[11px] text-mist">{sub}</div> : null}
        </div>
        {meta ? <div className="shrink-0">{meta}</div> : null}
      </div>
    );
  } else {
    body = (
      <div className={`flex min-w-0 items-center gap-3 ${className}`}>
        {avatarEl}
        <div className="min-w-0 flex-1">
          {nameEl}
          {sub ? <div className="truncate text-[11px] text-mist">{sub}</div> : null}
        </div>
        {meta ? <div className="shrink-0 text-right">{meta}</div> : null}
      </div>
    );
  }

  if (href) {
    return (
      <Link
        to={href}
        search={true}
        params={true}
        className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-core"
      >
        {body}
      </Link>
    );
  }
  return body;
}
