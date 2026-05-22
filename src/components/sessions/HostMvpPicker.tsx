import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Crown,
  Sparkles,
  Shield,
  Flame,
  HandHeart,
  TrendingUp,
  Users,
  Loader2,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import {
  getSessionMvpAwards,
  getMvpSuggestions,
  awardSessionMvp,
  revokeSessionMvp,
  logMvpSuggestionView,
  MVP_CATEGORIES,
  type MvpCategory,
} from "@/lib/mvp.functions";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { haptic } from "@/lib/haptics";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";

const CATEGORY_META: Record<
  MvpCategory,
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string; xp: number }
> = {
  mvp: { label: "Session MVP", icon: Crown, tone: "from-gold/30 to-amber-200/10 border-gold/50 text-gold", xp: 120 },
  leadership: { label: "Leadership", icon: Shield, tone: "from-emerald-core/25 to-emerald-glow/5 border-emerald-core/50 text-emerald-glow", xp: 80 },
  workrate: { label: "Workrate", icon: Flame, tone: "from-rose-400/20 to-amber-300/5 border-rose-400/40 text-rose-200", xp: 80 },
  respect: { label: "Respect", icon: HandHeart, tone: "from-sky-400/20 to-emerald-glow/5 border-sky-400/40 text-sky-200", xp: 60 },
  most_improved: { label: "Most Improved", icon: TrendingUp, tone: "from-violet-400/20 to-emerald-glow/5 border-violet-400/40 text-violet-200", xp: 50 },
  brotherhood: { label: "Brotherhood", icon: Users, tone: "from-emerald-glow/20 to-gold/10 border-emerald-glow/40 text-emerald-glow", xp: 40 },
};

export function HostMvpPicker({
  sessionId,
  sessionStatus,
  sessionStartAt,
}: {
  sessionId: string;
  sessionStatus?: string | null;
  sessionStartAt?: string | null;
}) {
  const { reduced } = useMotionPreference();
  const qc = useQueryClient();
  const awardsFn = useServerFn(getSessionMvpAwards);
  const suggestFn = useServerFn(getMvpSuggestions);
  const award = useServerFn(awardSessionMvp);
  const revoke = useServerFn(revokeSessionMvp);
  const logView = useServerFn(logMvpSuggestionView);

  const isReady =
    sessionStatus === "completed" ||
    (sessionStartAt && new Date(sessionStartAt).getTime() < Date.now());

  const awardsQ = useQuery({
    queryKey: ["mvp-awards", sessionId],
    queryFn: () => awardsFn({ data: { session_id: sessionId } }),
  });
  const suggestionsQ = useQuery({
    queryKey: ["mvp-suggestions", sessionId],
    queryFn: () => suggestFn({ data: { session_id: sessionId } }),
    enabled: !!isReady,
  });

  const [category, setCategory] = React.useState<MvpCategory>("mvp");
  const [celebrate, setCelebrate] = React.useState<MvpCategory | null>(null);

  const awardMut = useMutation({
    mutationFn: (vars: { user_id: string; reason?: string; ai_suggested?: boolean }) =>
      award({ data: { session_id: sessionId, category, ...vars } }),
    onSuccess: () => {
      haptic([12, 40, 18]);
      setCelebrate(category);
      window.setTimeout(() => setCelebrate(null), 1800);
      qc.invalidateQueries({ queryKey: ["mvp-awards", sessionId] });
      qc.invalidateQueries({ queryKey: ["mvp-suggestions", sessionId] });
      qc.invalidateQueries({ queryKey: ["rewards"] });
      qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
      qc.invalidateQueries({ queryKey: ["xp-feed"] });
      qc.invalidateQueries({ queryKey: ["mvp-history"] });
      toast.success(`${CATEGORY_META[category].label} awarded`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not award"),
  });

  const revokeMut = useMutation({
    mutationFn: (award_id: string) => revoke({ data: { award_id } }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ["mvp-awards", sessionId] });
      qc.invalidateQueries({ queryKey: ["mvp-suggestions", sessionId] });
      qc.invalidateQueries({ queryKey: ["rewards"] });
      qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
      qc.invalidateQueries({ queryKey: ["xp-feed"] });
      qc.invalidateQueries({ queryKey: ["mvp-history"] });
      if (res?.ok === false) {
        toast.message("Already revoked", { description: "This award was already removed." });
      } else {
        toast.success("Award revoked");
      }
    },
    onError: (e: any) => {
      const msg = e?.message ?? "Could not revoke";
      if (/24 hours/i.test(msg)) {
        toast.error("Revoke window expired", { description: "Awards can only be revoked within 24 hours." });
      } else {
        toast.error(msg);
      }
    },
  });

  if (!isReady) {
    return (
      <div className="rounded-3xl border border-border bg-card/60 p-5 text-center text-sm text-mist">
        <Crown className="mx-auto mb-2 h-6 w-6 text-gold/60" />
        MVP selection unlocks once the session is complete.
      </div>
    );
  }

  const awards = awardsQ.data?.awards ?? [];
  const currentAward = awards.find((a: any) => a.category === category);
  const candidates = suggestionsQ.data?.candidates ?? [];
  const awardedUserIds = new Set(awards.map((a: any) => a.user_id));
  const topReason = candidates[0]?.reason as string | undefined;

  // Log suggestion view (fairness audit) whenever new candidates list arrives
  const lastLoggedRef = React.useRef<string>("");
  React.useEffect(() => {
    if (!candidates.length) return;
    const ids = candidates.map((c: any) => c.user_id).filter(Boolean) as string[];
    const key = ids.join(",");
    if (key && key !== lastLoggedRef.current) {
      lastLoggedRef.current = key;
      logView({ data: { session_id: sessionId, candidate_ids: ids } }).catch(() => {});
    }
  }, [candidates, logView, sessionId]);

  return (
    <section className="relative space-y-4">
      {/* Header */}
      <div className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-br from-gold/10 via-emerald-core/5 to-onyx/80 p-5 backdrop-blur-xl shadow-emerald-soft">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-gold/50 bg-onyx/60">
            <Crown className="h-5 w-5 text-gold" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">Awaiting MVP</p>
            <h2 className="font-display text-lg font-bold text-pearl">Recognize your players</h2>
          </div>
        </div>
        {topReason && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-[11px] text-emerald-glow">
            <Sparkles className="h-3 w-3" />
            {topReason}
          </p>
        )}
      </div>

      {/* Category tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {MVP_CATEGORIES.map((c) => {
          const meta = CATEGORY_META[c];
          const Icon = meta.icon;
          const active = category === c;
          const done = awards.some((a: any) => a.category === c);
          return (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] transition ${
                active
                  ? `bg-gradient-to-br ${meta.tone} shadow-emerald-soft scale-105`
                  : "border-border bg-card/60 text-mist"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {meta.label}
              {done && <CheckCircle2 className="h-3 w-3 text-emerald-glow" />}
            </button>
          );
        })}
      </div>

      {/* Current award */}
      {currentAward && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-core/40 bg-emerald-core/10 p-3">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar userId={currentAward.user_id} avatarUrl={currentAward.profile?.avatar_url} displayName={currentAward.profile?.display_name} size={40} />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-pearl">
                {currentAward.profile?.display_name ?? "Player"}
              </p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
                {CATEGORY_META[category].label} awarded
              </p>
            </div>
          </div>
          <button
            onClick={() => revokeMut.mutate(currentAward.id)}
            disabled={revokeMut.isPending}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" /> Revoke
          </button>
        </div>
      )}

      {/* Candidates */}
      <div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          {currentAward ? "Change selection" : `Pick ${CATEGORY_META[category].label}`}
        </p>
        {suggestionsQ.isLoading ? (
          <div className="grid place-items-center py-8 text-mist">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : candidates.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card/60 p-5 text-center text-sm text-mist">
            No verified attendees yet. Once players check in, they appear here.
          </div>
        ) : (
          <ul className="space-y-2">
            {candidates.map((c: any, idx: number) => {
              const isSelected = currentAward?.user_id === c.user_id;
              const isOtherAward = awardedUserIds.has(c.user_id) && !isSelected;
              return (
                <li
                  key={c.user_id}
                  className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
                    isSelected
                      ? "border-gold/60 bg-gradient-to-br from-gold/15 to-emerald-core/5 shadow-emerald-soft"
                      : "border-border bg-card/60"
                  }`}
                >
                  <PlayerAvatar userId={c.user_id} avatarUrl={c.avatar_url} displayName={c.display_name} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-pearl">
                      {c.display_name ?? "Player"}
                    </p>
                    <p className="truncate text-[11px] text-mist">{c.reason}</p>
                  </div>
                  {idx === 0 && !isSelected && (
                    <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                      AI pick
                    </span>
                  )}
                  {isOtherAward && (
                    <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold">
                      Awarded
                    </span>
                  )}
                  <button
                    onClick={() =>
                      awardMut.mutate({
                        user_id: c.user_id,
                        reason: c.reason,
                        ai_suggested: idx === 0,
                      })
                    }
                    disabled={awardMut.isPending || isSelected}
                    className="rounded-full bg-gradient-emerald px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft disabled:opacity-50"
                  >
                    {isSelected ? "Selected" : "Award"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Celebration overlay */}
      <AnimatePresence>
        {celebrate && !reduced && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-onyx/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.4, rotate: -8, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 14 }}
              className="relative grid place-items-center"
            >
              <div className="absolute inset-0 -m-16 rounded-full bg-gradient-to-br from-gold/30 via-emerald-core/20 to-transparent blur-3xl" />
              <Crown className="relative h-28 w-28 text-gold drop-shadow-[0_0_40px_rgba(212,175,75,0.7)]" />
              <p className="relative mt-4 font-display text-xl font-bold text-pearl">
                {CATEGORY_META[celebrate].label}
              </p>
              <p className="relative text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
                +{CATEGORY_META[celebrate].xp} XP awarded
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function Avatar({ url, name }: { url?: string | null; name?: string | null }) {
  const initial = (name ?? "?").trim().charAt(0).toUpperCase();
  return url ? (
    <img
      src={url}
      alt=""
      className="h-10 w-10 shrink-0 rounded-full border border-border object-cover"
    />
  ) : (
    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-sm font-bold text-pearl">
      {initial}
    </div>
  );
}
