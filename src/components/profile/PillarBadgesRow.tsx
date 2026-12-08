import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyPillarBadges } from "@/lib/pillars.functions";
import { PILLARS_ENABLED, PILLAR_TIERS, type PillarId, type PillarTier } from "@/lib/pillars";
import { PILLAR_RULES, type PillarProgress } from "@/lib/pillar-rules";
import { PillarBadge } from "@/components/profile/PillarBadge";
import { useAuthReady } from "@/hooks/use-user-id";
import { hapticSelection } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

// Neutral, earned-by-showing-up copy. Iman wording stays attendance-based pending faith review.
const COPY: Record<PillarId, { name: string; blurb: string }> = {
  iman: { name: "Iman", blurb: "Earned by turning up, session after session, week after week." },
  leadership: { name: "Leadership", blurb: "Earned by steady, validated play and showing up for the group." },
  workrate: { name: "Workrate", blurb: "Earned by a high attendance ratio and sustained effort across weeks." },
  ikhlas: { name: "Ikhlas", blurb: "" },
  respect: { name: "Respect", blurb: "Earned by reliable discipline: on time, no no-shows, clean conduct." },
};

const SEEN_KEY = "ilwir.pillars.seen.v1";
function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function PillarBadgesRow() {
  const { user, isReady } = useAuthReady();
  const fn = useServerFn(getMyPillarBadges);
  const q = useQuery({
    queryKey: ["pillar-badges", user?.id ?? null],
    queryFn: () => fn(),
    enabled: isReady && !!user,
    staleTime: 60_000,
    retry: false,
    throwOnError: false,
  });
  const [selected, setSelected] = React.useState<PillarId | null>(null);
  const [animate, setAnimate] = React.useState<Set<string>>(new Set());

  // Play the unlock animation once per earned tier per device.
  React.useEffect(() => {
    if (!q.data) return;
    const seen = readSeen();
    const fresh = q.data.earned.map((e) => `${e.pillar}:${e.tier}`).filter((k) => !seen.has(k));
    if (fresh.length === 0) return;
    const isNew = new Set(q.data.newlyEarned.map((e) => `${e.pillar}:${e.tier}`));
    setAnimate(new Set(fresh.filter((k) => isNew.has(k))));
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...fresh]));
    } catch {
      /* storage unavailable */
    }
  }, [q.data]);

  if (!isReady || !user || !q.data) return null;
  const data = q.data;
  const byPillar = new Map<PillarId, PillarProgress>(data.progress.map((p) => [p.pillar, p]));

  return (
    <section data-testid="pillar-badges" className="mx-5 mt-4 rounded-2xl border border-gold/30 bg-card/85 p-4 backdrop-blur-md">
      <p className="mb-3 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold">Pillars</p>
      <div className="grid grid-cols-4 gap-2">
        {PILLARS_ENABLED.map((p) => {
          const pr = byPillar.get(p.id);
          if (!pr) return null;
          const shown: PillarTier = pr.tier ?? "bronze";
          const earned = !!pr.tier;
          const r = 29;
          const c = 2 * Math.PI * r;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                hapticSelection();
                setSelected(p.id);
              }}
              className="flex min-w-0 flex-col items-center gap-1 rounded-xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
              aria-label={`${COPY[p.id].name}, ${earned ? shown : "locked"}, ${pr.pct}% to next tier`}
            >
              <span className="relative grid h-[68px] w-[68px] place-items-center">
                {pr.next && (
                  <svg aria-hidden viewBox="0 0 68 68" className="absolute inset-0 h-full w-full -rotate-90">
                    <circle cx="34" cy="34" r={r} fill="none" stroke="currentColor" strokeWidth="2" className="text-border" />
                    {pr.pct > 0 && (
                      <circle
                        cx="34" cy="34" r={r} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                        strokeDasharray={c} strokeDashoffset={c - (pr.pct / 100) * c}
                        className="text-emerald-core"
                      />
                    )}
                  </svg>
                )}
                <PillarBadge pillar={p.id} tier={shown} earned={earned} size={52} animateUnlock={animate.has(`${p.id}:${shown}`)} />
              </span>
              <span className={cn("w-full text-center text-[10px] font-semibold uppercase tracking-[0.06em] [overflow-wrap:anywhere]", earned ? "text-pearl" : "text-mist")}>
                {COPY[p.id].name}
              </span>
            </button>
          );
        })}
      </div>
      <PillarSheet pillar={selected} progress={selected ? byPillar.get(selected) : undefined} onClose={() => setSelected(null)} />
    </section>
  );
}

function PillarSheet({ pillar, progress, onClose }: { pillar: PillarId | null; progress?: PillarProgress; onClose: () => void }) {
  const rule = pillar ? PILLAR_RULES[pillar] : null;
  return (
    <Sheet open={!!pillar} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[82dvh] overflow-y-auto rounded-t-3xl border-gold/30 bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-6">
        {pillar && progress && rule && (
          <div className="mx-auto w-full max-w-md">
            <SheetHeader className="pr-8 text-left">
              <div className="flex items-center gap-3">
                <PillarBadge pillar={pillar} tier={progress.tier ?? "bronze"} earned={!!progress.tier} size={72} />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">{progress.tier ?? "Locked"}</p>
                  <SheetTitle className="font-display text-2xl font-black text-pearl">{COPY[pillar].name}</SheetTitle>
                </div>
              </div>
              <SheetDescription className="mt-3 text-sm leading-relaxed text-mist">{COPY[pillar].blurb}</SheetDescription>
            </SheetHeader>
            <div className="mt-5 rounded-2xl border border-border bg-card p-4">
              {progress.next && progress.nextRule ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold">Next: {progress.next}</p>
                  {progress.nextLocked ? (
                    <p className="mt-2 text-xs text-mist">This tier needs an endorsement that is not available yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-xs text-pearl">
                      {progress.nextRule.stat !== undefined && rule.stat && (
                        <Gate label="Rating" have={progress.have.stat ?? 0} need={progress.nextRule.stat} />
                      )}
                      <Gate label="Validated sessions" have={progress.have.sessions} need={progress.nextRule.sessions} />
                      <Gate label="Weeks in a row" have={progress.have.streakWeeks} need={progress.nextRule.streakWeeks} />
                    </ul>
                  )}
                </>
              ) : (
                <p className="text-xs font-bold text-emerald-glow">All tiers earned</p>
              )}
              <div className="mt-3 flex gap-1.5" aria-hidden>
                {PILLAR_TIERS.map((t) => (
                  <span key={t} className={cn("h-1.5 flex-1 rounded-full", progress.tier && PILLAR_TIERS.indexOf(t) <= PILLAR_TIERS.indexOf(progress.tier) ? "bg-gold" : "bg-secondary")} />
                ))}
              </div>
              <p className="mt-3 text-[11px] text-mist">Only validated sessions count. One session per day. Earned badges stay yours.</p>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Gate({ label, have, need }: { label: string; have: number; need: number }) {
  const pct = Math.min(100, Math.round((have / need) * 100));
  return (
    <li>
      <div className="flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="font-mono font-bold text-emerald-glow">{Math.round(have)}/{need}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow" style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
