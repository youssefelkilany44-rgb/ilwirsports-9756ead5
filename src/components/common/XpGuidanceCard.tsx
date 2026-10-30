/**
 * Dismissible "How XP & rewards work" explainer.
 * Used on /leaderboards and inside the profile ranks section.
 *
 * READ-ONLY surface: numbers mirror the live award_xp amounts and the
 * REWARDS catalogue. Source of truth is in `xp_events` / award_xp RPC and
 * `src/lib/rewards-catalog.ts`. Do not edit values here — they are display
 * copy, not logic.
 *
 * Locked tiers: rewards above the user's current level are shown as
 * luxurious locked tiles (code hidden). The lock decoration scales in
 * ornateness with tier level (Lv3 simple → Lv30 most ornate).
 */
import { useEffect, useState } from "react";
import { Info, X, Trophy, Moon } from "lucide-react";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";
import { levelFromXp } from "@/lib/xp-utils";
import { cn } from "@/lib/utils";
import { LockTile } from "@/components/rewards/LockTile";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const STORAGE_PREFIX = "ilwir.xp-guide.dismissed.";

type EarnRow = { label: string; xp: string; note?: string };
type EarnGroup = { title: string; rows: EarnRow[] };

// T056 / FR-023 — display copy only. Every amount here must match a real award
// rule; `src/test/xp-sources-canonical.test.ts` fails if this table and the
// engine disagree, in either direction.
export const EARN_GROUPS: EarnGroup[] = [
  {
    title: "Show up & play",
    rows: [
      { label: "Join a session", xp: "+20", note: "tap Join — instant" },
      { label: "Attend (QR check-in)", xp: "+40", note: "scan at the venue" },
      { label: "Host a session", xp: "+80", note: "create + run it" },
      { label: "Golden Session check-in", xp: "+60", note: "one glowing session per city / week" },
    ],
  },
  {
    title: "Win awards (count, not XP, ranks MVP board)",
    rows: [
      { label: "MVP", xp: "+120" },
      { label: "Leadership · Workrate", xp: "+80 each" },
      { label: "Respect", xp: "+60" },
      { label: "Most Improved", xp: "+50" },
      { label: "Brotherhood", xp: "+40" },
    ],
  },
  {
    title: "Weekly missions",
    rows: [
      { label: "Complete a weekly mission", xp: "+15–25", note: "small wins add up" },
      { label: "Weekly milestone (6 in a week)", xp: "+150", note: "the big unlock" },
    ],
  },
  {
    title: "Keep your streak",
    rows: [
      { label: "3-day · 7-day", xp: "+50 / +100" },
      { label: "14-day · 30-day", xp: "+200 / +500" },
      { label: "60-day · 100-day", xp: "+1000 / +2000", note: "legendary" },
    ],
  },
  {
    title: "Bring the team",
    rows: [{ label: "Invite a friend who joins", xp: "+50", note: "per friend, once" }],
  },
  {
    title: "Personal Barakah (private, never ranked)",
    rows: [{ label: "Log a prayer", xp: "+15", note: "between you and Allah" }],
  },
];

type Props = {
  /** Unique storage id so leaderboard + profile cards can be dismissed independently. */
  storageId: string;
  variant?: "card" | "inline";
};

export function XpGuidanceCard({ storageId, variant = "card" }: Props) {
  const key = STORAGE_PREFIX + storageId;
  // Keep SSR and the first client render identical. Reading localStorage
  // during render makes a previously dismissed card disappear before
  // hydration, which triggers React 19's hydration recovery on profile.
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(key) === "1");
    } catch {
      // Storage can be unavailable in private/webview contexts; keep visible.
    }
  }, [key]);

  const { totalXp } = useMyTotalXp();
  const myLevel = totalXp == null ? null : levelFromXp(totalXp).level;

  if (dismissed) return null;

  return (
    <section
      className={
        variant === "card"
          ? "mx-4 rounded-2xl border border-gold/25 bg-gradient-to-br from-card to-card/60 p-4 shadow-gold-soft"
          : "rounded-2xl border border-gold/25 bg-card/60 p-4"
      }
      aria-label="How XP and rewards work"
    >
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gold/15 text-gold">
          <DiamondIcon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-gold">
            The Loop
          </p>
          <p className="font-display text-[15px] font-bold text-pearl">
            Play → XP → Level → Reward
          </p>
          <p className="mt-1 text-[12px] leading-snug text-mist">
            Every session, prayer and host action earns XP. Hit a level and a real discount code
            unlocks in the store.
          </p>
        </div>
        <button
          aria-label="Dismiss"
          onClick={() => {
            try {
              window.localStorage.setItem(key, "1");
            } catch {}
            setDismissed(true);
          }}
          className="grid h-7 w-7 place-items-center rounded-full border border-border/60 text-mist hover:text-pearl"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <button
        onClick={() => setOpen((v) => !v)}
        className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
      >
        <Info className="h-3.5 w-3.5" />
        {open ? "Hide details" : "How it works"}
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-border/40 pt-3">
          <div className="space-y-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Earn XP — every action counts
            </p>
            {EARN_GROUPS.map((g) => (
              <div key={g.title} className="rounded-xl border border-border/40 bg-card/40 p-2.5">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-glow/90">
                  {g.title}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {g.rows.map((r) => (
                    <li
                      key={r.label}
                      className="flex items-start justify-between gap-3 text-[12px] text-pearl"
                    >
                      <span className="min-w-0">
                        {r.label}
                        {r.note && <span className="ml-1.5 text-[10px] text-mist">— {r.note}</span>}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-emerald-glow">
                        {r.xp}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Unlock rewards
            </p>
            <ul className="mt-1.5 space-y-1">
              {REWARDS_CATALOG.map((r) => {
                const unlocked = myLevel != null && myLevel >= r.level;
                return (
                  <li
                    key={r.code}
                    className={cn(
                      "flex items-center justify-between text-[12px]",
                      unlocked ? "text-pearl" : "text-mist",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className={cn("h-3 w-3", unlocked ? "text-gold" : "text-mist")} />
                      Lv {r.level} · {r.label}
                    </span>
                    {unlocked ? (
                      <span className="animate-fade-in rounded-full bg-gold/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-gold ring-1 ring-gold/60">
                        {r.code} · {r.percent}%
                      </span>
                    ) : (
                      <LockTile level={r.level} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Golden Session explainer */}
          <div className="rounded-xl border border-gold/30 bg-gradient-to-br from-amber-500/10 to-transparent p-3">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold">
              <DiamondIcon className="h-3 w-3" /> Golden Session
            </p>
            <p className="mt-1 text-[12px] leading-snug text-pearl">
              Each week one session per city glows ✨. Check in to earn a luxury XP bonus — one
              shot, one city, one winner.
            </p>
          </div>

          {/* Personal Barakah explainer */}
          <div className="rounded-xl border border-emerald-glow/25 bg-gradient-to-br from-emerald-glow/10 to-transparent p-3">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-glow">
              <Moon className="h-3 w-3" /> Personal Barakah
            </p>
            <p className="mt-1 text-[12px] leading-snug text-pearl">
              Prayers and Deen grow your Personal Barakah — a private track between you and Allah.
              Never ranked, never shared. Keep your intention pure.
            </p>
          </div>

          <p className="text-[10.5px] leading-snug text-mist">
            Codes apply at checkout in the store once unlocked.
          </p>
        </div>
      )}
    </section>
  );
}
