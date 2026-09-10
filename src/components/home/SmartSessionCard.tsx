import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useI18n } from "@/lib/i18n";
import { useUserId } from "@/hooks/use-user-id";

/**
 * Wraps PremiumSessionCard with two Turn-3 overlays:
 *  - "Friends playing" chip listing up to 3 followed users
 *  - Realtime "+1 just joined" flash when session_participants count rises
 */
function SmartSessionCardImpl({
  session,
  friends = [],
  initialJoined,
  variant = "carousel",
}: {
  session: any;
  friends?: { name: string; avatar?: string | null }[];
  initialJoined?: number;
  variant?: "carousel" | "list";
}) {
  const { reduced } = useMotionPreference();
  const userId = useUserId();
  const { t } = useI18n();
  const [pulse, setPulse] = React.useState<number | null>(null);
  const lastCountRef = React.useRef<number | null>(initialJoined ?? null);
  const instanceId = React.useId();

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    // Participants are readable to signed-in users only; a guest subscription
    // just produced permission errors.
    if (userId === null) return;
    let cancelled = false;
    const cleanup = createSafeChannel(`smart-sp:${session.id}:${instanceId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${session.id}`,
        },
        async () => {
          if (cancelled) return;
          const { count } = await supabase
            .from("session_participants")
            .select("id", { count: "exact", head: true })
            .eq("session_id", session.id)
            .in("status", ["joined", "attended"]);
          if (cancelled || typeof count !== "number") return;
          const prev = lastCountRef.current;
          lastCountRef.current = count;
          if (prev != null && count > prev) {
            setPulse(count);
            window.setTimeout(() => setPulse(null), 2400);
          }
        },
      ),
    );
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [session.id, instanceId, userId]);

  return (
    <motion.div
      className="relative rounded-[var(--radius-card)]"
      whileTap={reduced ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      style={{
        boxShadow:
          "0 10px 32px -18px oklch(0.45 0.16 160 / 0.55), inset 0 1px 0 0 oklch(1 0 0 / 0.04)",
      }}
    >
      <PremiumSessionCard s={session} variant={variant} />

      {friends.length > 0 && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-onyx/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow shadow-emerald-soft backdrop-blur-md">
          <Users className="h-3 w-3" />
          {friends[0].name.split(" ")[0]}
          {friends.length > 1 && ` +${friends.length - 1}`}
        </div>
      )}

      <AnimatePresence>
        {pulse !== null && (
          <motion.div
            key={pulse}
            initial={{ opacity: 0, y: -8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={reduced ? { duration: 0 } : { duration: 0.35 }}
            className="pointer-events-none absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/60 bg-emerald-core/25 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow shadow-emerald-glow"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-glow" />
            {t("home.session.justJoined")}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export const SmartSessionCard = React.memo(SmartSessionCardImpl);
