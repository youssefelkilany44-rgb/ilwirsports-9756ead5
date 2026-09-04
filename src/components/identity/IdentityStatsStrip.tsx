/**
 * IdentityStatsStrip — compact "premium player identity" row.
 *
 * Renders the public-safe identity snapshot (level, tier name, total XP,
 * streak, best rank) returned by `getPlayerQuickProfile().identity`.
 *
 * Used on:
 *   - PlayerQuickSheet (preview popup from the leaderboards / avatars)
 *   - /u/$handle full profile hero
 *
 * Static-premium per ILWIR motion policy: no looping animations.
 * Streak is optional — passed in by the caller when known (self only;
 * other users' xp_events are RLS-protected).
 */
import { Flame, Trophy, TrendingUp } from "lucide-react";
import type { MembershipTier } from "@/lib/membership-perks";
import { TIER_LABEL } from "@/lib/membership-perks";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  identity: {
    total_xp: number;
    level: number;
    tier_name: string;
    best_rank: number | null;
  };
  /** Optional streak (self only — other users' xp_events are private). */
  streak?: number | null;
  /** Membership tier. Null means the membership read is unavailable. */
  tier?: MembershipTier | null;
  className?: string;
};

function fmtXp(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}k`;
  return String(n);
}

function fmtRank(n: number | null): string {
  if (n == null) return "—";
  if (n >= 1000) return `${Math.round(n / 100) / 10}k`;
  return `#${n}`;
}

export function IdentityStatsStrip({ identity, streak, tier = null, className }: Props) {
  const cells: Array<{ label: string; value: string; icon: React.ReactNode; tone: string }> = [
    {
      label: "Level",
      value: `Lv ${identity.level}`,
      icon: <TrendingUp className="h-3 w-3" />,
      tone: "text-emerald-glow",
    },
    {
      label: identity.tier_name,
      value: tier ? TIER_LABEL[tier] : "Unavailable",
      icon: <DiamondIcon className="h-3 w-3" />,
      tone: "text-gold",
    },
    {
      label: "Total XP",
      value: fmtXp(identity.total_xp),
      icon: <DiamondIcon className="h-3 w-3" />,
      tone: "text-pearl",
    },
    {
      label: "Streak",
      value: streak != null ? `${streak}d` : "—",
      icon: <Flame className="h-3 w-3" />,
      tone: streak && streak > 0 ? "text-gold" : "text-mist",
    },
    {
      label: "Best rank",
      value: fmtRank(identity.best_rank),
      icon: <Trophy className="h-3 w-3" />,
      tone: identity.best_rank != null ? "text-gold" : "text-mist",
    },
  ];

  return (
    <div
      className={cn(
        // Solid bg (no backdrop-filter) — backdrop-blur here creates its own
        // stacking context and visibly bleeds through the Reputation expand
        // modal's backdrop on Chromium. Solid surface = clean layering.
        "mt-3 grid grid-cols-5 gap-1.5 rounded-2xl border border-gold/20 bg-onyx/80 p-2",
        className,
      )}
      aria-label="Player identity snapshot"
    >
      {cells.map((c, i) => (
        <div
          key={i}
          className="flex min-w-0 flex-col items-center justify-center rounded-xl bg-card/40 px-1.5 py-1.5 text-center"
        >
          <p className="flex items-center justify-center gap-1 font-mono text-[8.5px] uppercase tracking-[0.18em] text-mist">
            <span className={c.tone}>{c.icon}</span>
            <span className="truncate">{c.label}</span>
          </p>
          <p
            className={cn(
              "mt-0.5 truncate font-display text-[13px] font-black leading-none",
              c.tone,
            )}
          >
            {c.value}
          </p>
        </div>
      ))}
    </div>
  );
}
