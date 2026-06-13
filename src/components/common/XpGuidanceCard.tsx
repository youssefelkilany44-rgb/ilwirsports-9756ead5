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
import { useState } from "react";
import { Info, Sparkles, X, Trophy, Lock, Sparkle, Gem, Crown, Moon } from "lucide-react";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { useMyTotalXp } from "@/hooks/use-my-total-xp";
import { levelFromXp } from "@/lib/xp-utils";
import { cn } from "@/lib/utils";

const STORAGE_PREFIX = "ilwir.xp-guide.dismissed.";

const EARN_ROWS: { label: string; xp: number; note?: string }[] = [
  { label: "Join a session", xp: 20 },
  { label: "Attend (QR check-in)", xp: 40 },
  { label: "Host a session", xp: 80 },
  { label: "Earn MVP", xp: 120 },
  { label: "Complete a weekly plan", xp: 26 },
  { label: "Log a prayer", xp: 15, note: "Personal Barakah — never ranked" },
];

type Props = {
  /** Unique storage id so leaderboard + profile cards can be dismissed independently. */
  storageId: string;
  variant?: "card" | "inline";
};

/** Luxurious lock styling scales with tier rank. */
function LockTile({ level }: { level: number }) {
  const tier =
    level >= 30 ? "legend" : level >= 20 ? "champion" : level >= 12 ? "vanguard" : level >= 6 ? "plus" : "rising";
  const cfg = {
    rising:   { ring: "ring-gold/30",    grad: "from-zinc-700/40 to-zinc-900/40",    icon: Lock,   accent: "text-mist" },
    plus:     { ring: "ring-gold/40",    grad: "from-amber-700/30 to-zinc-900/40",   icon: Lock,   accent: "text-gold/80" },
    vanguard: { ring: "ring-gold/60",    grad: "from-amber-600/40 to-amber-900/50",  icon: Sparkle, accent: "text-gold" },
    champion: { ring: "ring-gold/80",    grad: "from-amber-500/50 to-amber-800/60",  icon: Gem,    accent: "text-gold" },
    legend:   { ring: "ring-gold",       grad: "from-amber-300/70 via-amber-500/60 to-amber-900/70", icon: Crown, accent: "text-gold drop-shadow-[0_0_6px_rgba(255,200,80,0.55)]" },
  }[tier];
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br px-2 py-0.5 font-mono text-[10px] font-semibold ring-1",
        cfg.grad,
        cfg.ring,
        cfg.accent,
      )}
      aria-label={`Locked — unlock at level ${level}`}
    >
      <Icon className="h-3 w-3" />
      Unlock at Lv {level}
    </span>
  );
}

export function XpGuidanceCard({ storageId, variant = "card" }: Props) {
  const key = STORAGE_PREFIX + storageId;
  const initial =
    typeof window !== "undefined" && window.localStorage.getItem(key) === "1";
  const [dismissed, setDismissed] = useState(initial);
  const [open, setOpen] = useState(false);

  const totalXp = useMyTotalXp();
  const myLevel = levelFromXp(totalXp).level;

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
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-gold">
            The Loop
          </p>
          <p className="font-display text-[15px] font-bold text-pearl">
            Play → XP → Level → Reward
          </p>
          <p className="mt-1 text-[12px] leading-snug text-mist">
            Every session, prayer and host action earns XP. Hit a level and a real
            discount code unlocks in the store.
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
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Earn XP
            </p>
            <ul className="mt-1.5 space-y-1">
              {EARN_ROWS.map((r) => (
                <li
                  key={r.label}
                  className="flex items-center justify-between text-[12px] text-pearl"
                >
                  <span>
                    {r.label}
                    {r.note && (
                      <span className="ml-1.5 text-[10px] text-mist">({r.note})</span>
                    )}
                  </span>
                  <span className="font-semibold tabular-nums text-emerald-glow">
                    +{r.xp}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
              Unlock rewards
            </p>
            <ul className="mt-1.5 space-y-1">
              {REWARDS_CATALOG.map((r) => {
                const unlocked = myLevel >= r.level;
                return (
                  <li
                    key={r.code}
                    className={cn(
                      "flex items-center justify-between text-[12px]",
                      unlocked ? "text-pearl" : "text-mist",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className={cn("h-3 w-3", unlocked ? "text-gold" : "text-mist/60")} />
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
              <Sparkles className="h-3 w-3" /> Golden Session
            </p>
            <p className="mt-1 text-[12px] leading-snug text-pearl">
              Each week one session per city glows ✨. Check in to earn a luxury
              XP bonus — one shot, one city, one winner.
            </p>
          </div>

          {/* Personal Barakah explainer */}
          <div className="rounded-xl border border-emerald-glow/25 bg-gradient-to-br from-emerald-glow/10 to-transparent p-3">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-glow">
              <Moon className="h-3 w-3" /> Personal Barakah
            </p>
            <p className="mt-1 text-[12px] leading-snug text-pearl">
              Prayers and Deen grow your Personal Barakah — a private track
              between you and Allah. Never ranked, never shared. Keep your
              intention pure.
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
