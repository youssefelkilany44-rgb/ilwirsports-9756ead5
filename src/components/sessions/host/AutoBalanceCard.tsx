import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Zap, Loader2, ShieldCheck, Hand, Shield, Target, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { autoBalanceSessionTeams } from "@/lib/sessions.functions";

/**
 * Position glyph + label per pickup slot. Kept local so the host dashboard
 * never imports the pure balancer (zero client-bundle cost). Icons match
 * `PositionPicker` exactly so the same slot reads the same way everywhere.
 */
const POSITION_META: Record<string, { Icon: LucideIcon; label: string; tone: string }> = {
  GK: { Icon: Hand, label: "GK", tone: "text-gold" },
  DEF: { Icon: Shield, label: "DEF", tone: "text-emerald-glow" },
  MID: { Icon: Zap, label: "MID", tone: "text-emerald-glow" },
  FWD: { Icon: Target, label: "FWD", tone: "text-pearl" },
};

type BalancedPlayer = { id: string; position: string; glicko: number };
type BalanceResult = {
  teamA: BalancedPlayer[];
  teamB: BalancedPlayer[];
  avgRatingA: number;
  avgRatingB: number;
  ratingDelta: number;
  withinTolerance: boolean;
};

function TeamColumn({
  title,
  players,
  avg,
  accent,
}: {
  title: string;
  players: BalancedPlayer[];
  avg: number;
  accent: "emerald" | "gold";
}) {
  return (
    <div
      className={`flex-1 rounded-xl border bg-black/30 p-3 ${
        accent === "emerald" ? "border-emerald-core/40" : "border-[var(--border-active-gold)]"
      }`}
    >
      <div className="flex items-baseline justify-between">
        <p
          className={`text-[10px] font-bold uppercase tracking-[0.22em] ${
            accent === "emerald" ? "text-emerald-glow" : "text-gold"
          }`}
        >
          {title}
        </p>
        <p className="font-display text-sm font-bold text-pearl" aria-label={`Average rating ${avg}`}>
          {avg}
        </p>
      </div>
      <ul className="mt-2 space-y-1.5">
        {players.map((p) => {
          const meta = POSITION_META[p.position] ?? POSITION_META.MID;
          return (
            <li key={p.id} className="flex items-center gap-2 text-[12px]">
              <meta.Icon aria-hidden className={`h-3 w-3 shrink-0 ${meta.tone}`} />
              <span className={`font-bold uppercase tracking-wider ${meta.tone}`}>{meta.label}</span>
              <span className="ml-auto text-mist">{p.glicko}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Host-only squad auto-balancer. Shown on the Overview tab of the Host
 * Dashboard for football/futsal sessions. Calls the HOST-gated server fn,
 * renders Team A vs Team B with average Glicko and a fairness verdict.
 * Purely advisory — nothing is persisted until the host publishes fixtures.
 */
export function AutoBalanceCard({ sessionId }: { sessionId: string }) {
  const balanceFn = useServerFn(autoBalanceSessionTeams);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BalanceResult | null>(null);

  async function handleBalance() {
    if (loading) return;
    setLoading(true);
    try {
      const r = (await balanceFn({ data: { sessionId } })) as unknown as BalanceResult;
      setResult(r);
      if (r.withinTolerance) {
        toast.success("Teams balanced — ratings within ±25.");
      } else {
        toast.message("Teams split with best possible balance.", {
          description: `Rating gap ${r.ratingDelta} pts exceeds ±25 for this pool.`,
        });
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Auto-balance failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-emerald-core/40 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            Squad balancer
          </p>
          <p className="mt-1 text-[11px] text-mist">
            Split active players into two fair teams by position + Glicko rating.
          </p>
        </div>
        <button
          type="button"
          onClick={handleBalance}
          disabled={loading}
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-emerald-glow bg-emerald-core/15 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow transition hover:bg-emerald-core/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Zap className="h-3.5 w-3.5" aria-hidden />
          )}
          {loading ? "Balancing…" : "Auto-Balance Teams"}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {result && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <TeamColumn
                title="Team A"
                players={result.teamA}
                avg={result.avgRatingA}
                accent="emerald"
              />
              <TeamColumn
                title="Team B"
                players={result.teamB}
                avg={result.avgRatingB}
                accent="gold"
              />
            </div>
            <p
              className="mt-2 flex items-center gap-1.5 text-[11px]"
              role="status"
              data-testid="balance-verdict"
            >
              {result.withinTolerance ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-glow" aria-hidden />
                  <span className="text-emerald-glow">
                    Fair match — rating gap {result.ratingDelta} pts.
                  </span>
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5 text-gold" aria-hidden />
                  <span className="text-gold">
                    Best possible split — gap {result.ratingDelta} pts exceeds ±25 for this pool.
                  </span>
                </>
              )}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
