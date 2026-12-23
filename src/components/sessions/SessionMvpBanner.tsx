import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Crown, Shield, Flame, HandHeart, TrendingUp, Users, ArrowRight } from "lucide-react";
import { getSessionMvpAwards, type MvpCategory } from "@/lib/mvp.functions";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const META: Record<MvpCategory, { label: string; icon: any; tone: string }> = {
  mvp: {
    label: "Session MVP",
    icon: Crown,
    tone: "from-gold/30 to-amber-200/10 border-gold/60 text-gold",
  },
  leadership: {
    label: "Leadership",
    icon: Shield,
    tone: "from-emerald-core/25 to-emerald-glow/5 border-emerald-core/50 text-emerald-glow",
  },
  workrate: {
    label: "Workrate",
    icon: Flame,
    tone: "from-rose-400/20 to-amber-300/5 border-rose-400/40 text-rose-200",
  },
  respect: {
    label: "Respect",
    icon: HandHeart,
    tone: "from-sky-400/20 to-emerald-glow/5 border-sky-400/40 text-sky-200",
  },
  most_improved: {
    label: "Most Improved",
    icon: TrendingUp,
    tone: "from-violet-400/20 to-emerald-glow/5 border-violet-400/40 text-violet-200",
  },
  brotherhood: {
    label: "Brotherhood",
    icon: Users,
    tone: "from-emerald-glow/20 to-gold/10 border-emerald-glow/40 text-emerald-glow",
  },
};

export function SessionMvpBanner({
  sessionId,
  currentUserId,
}: {
  sessionId: string;
  currentUserId?: string | null;
}) {
  const { reduced } = useMotionPreference();
  const qc = useQueryClient();
  const fn = useServerFn(getSessionMvpAwards);
  const { data } = useQuery({
    queryKey: ["mvp-awards", sessionId],
    queryFn: () => fn({ data: { session_id: sessionId } }),
    // Awards are read through an auth-only server fn; don't fire it for a
    // signed-out visitor (it 401s and the banner has nothing to show anyway).
    enabled: !!currentUserId,
  });

  // Realtime: any insert/delete on this session's awards refreshes everything
  // that depends on XP / achievements / rankings / MVP history.
  React.useEffect(() => {
    const ch = supabase.channel(`mvp-awards-${sessionId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_mvp_awards",
        filter: `session_id=eq.${sessionId}`,
      },
      () => {
        qc.invalidateQueries({ queryKey: ["mvp-awards", sessionId] });
        qc.invalidateQueries({ queryKey: ["mvp-history"] });
        qc.invalidateQueries({ queryKey: ["rewards"] });
        qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
        qc.invalidateQueries({ queryKey: ["xp-feed"] });
        qc.invalidateQueries({ queryKey: ["identity"] });
      },
    );
    safeSubscribe(ch);
    return () => {
      void safeRemoveChannel(ch);
    };
  }, [sessionId, qc]);

  const awards = data?.awards ?? [];
  if (!awards.length) return null;

  const mine = currentUserId ? awards.filter((a: any) => a.user_id === currentUserId) : [];

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {mine.map((a: any) => {
          const m = META[a.category as MvpCategory];
          const Icon = m.icon;
          const canRevoke = Date.now() - new Date(a.created_at).getTime() < 24 * 3600 * 1000;
          return (
            <motion.div
              key={a.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 220, damping: 20 }}
              className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br ${m.tone} p-5 shadow-emerald-soft backdrop-blur-xl`}
            >
              <div
                className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold/10 blur-2xl"
                aria-hidden
              />
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl border border-gold/60 bg-onyx/60">
                  <Icon className="h-6 w-6 text-gold drop-shadow-[0_0_18px_rgba(212,175,75,0.7)]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                    You earned
                  </p>
                  <h3 className="truncate font-display text-lg font-bold text-pearl">{m.label}</h3>
                </div>
                <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                  +XP
                </span>
              </div>
              {a.reason && (
                <p className="mt-3 text-xs leading-relaxed text-pearl/90">"{a.reason}"</p>
              )}
              {canRevoke && (
                <p className="mt-2 inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.22em] text-mist">
                  <DiamondIcon className="h-3 w-3" /> Confirmed within 24h
                </p>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>

      {/* All session awards (subtle chips visible to everyone) */}
      <div className="flex flex-wrap gap-2">
        {awards.map((a: any) => {
          const m = META[a.category as MvpCategory];
          const Icon = m.icon;
          const isMine = a.user_id === currentUserId;
          return (
            <span
              key={a.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] ${
                isMine
                  ? "border-gold/60 bg-gold/10 text-gold"
                  : "border-border bg-card/60 text-mist"
              }`}
              title={a.profile?.display_name ? `${m.label} — ${a.profile.display_name}` : m.label}
            >
              <Icon className="h-3 w-3" />
              {m.label}
              {a.profile?.display_name && (
                <span className="ml-1 normal-case tracking-normal text-pearl/80">
                  · {a.profile.display_name}
                </span>
              )}
            </span>
          );
        })}
      </div>

      <Link
        to="/sessions/$sessionId/recap"
        params={{ sessionId }}
        className="inline-flex items-center gap-1.5 self-start rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
      >
        View recap <ArrowRight className="h-3 w-3" />
      </Link>
    </div>
  );
}
