import { Link } from "@tanstack/react-router";
import { Bell, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { useAuth } from "@/lib/auth";
import { listMyAccessRequests } from "@/lib/sessions.functions";

export function TopBar() {
  const { barakah, toggleBarakah, barakahIntensity, cycleBarakahIntensity } = useApp();
  const { user } = useAuth();
  const listFn = useServerFn(listMyAccessRequests);
  const { data: notifData } = useQuery({
    queryKey: ["my-access-requests"],
    queryFn: async () => {
      try {
        const result = await listFn({ data: { limit: 50 } });
        return Array.isArray(result) ? result : [];
      } catch {
        return [];
      }
    },
    enabled: !!user,
    staleTime: 30_000,
  });
  const unreadCount = Array.isArray(notifData)
    ? (notifData as Array<{ status: string }>).filter(
        (r) => r.status === "approved" || r.status === "rejected" || r.status === "pending",
      ).length
    : 0;
  const hasUnread = unreadCount > 0;

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border/60 bg-background/70 px-5 py-3 backdrop-blur-2xl">
      {/* tinted hairline that follows the active tab accent */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -bottom-px h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--tab-accent) 60%, transparent), transparent)",
        }}
      />
      <Link to="/" className="flex items-center gap-2">
        <motion.div
          className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-emerald glow-emerald-sm"
          animate={{ boxShadow: [
            "0 0 0 1px oklch(0.68 0.16 158 / 0.25), 0 6px 18px -8px oklch(0.68 0.16 158 / 0.45)",
            "0 0 0 1px oklch(0.68 0.16 158 / 0.45), 0 14px 38px -14px oklch(0.68 0.16 158 / 0.65)",
            "0 0 0 1px oklch(0.68 0.16 158 / 0.25), 0 6px 18px -8px oklch(0.68 0.16 158 / 0.45)",
          ] }}
          transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </motion.div>
        <div className="leading-none">
          <p className="font-display text-[15px] font-bold tracking-[0.18em] text-pearl">ILWIR</p>
          <p className="text-[9px] uppercase tracking-[0.3em] text-mist">No Ego. Just ILWIR.</p>
        </div>
      </Link>

      <div className="flex items-center gap-2">
        <motion.button
          onClick={toggleBarakah}
          aria-pressed={barakah}
          whileTap={tap}
          transition={transitions.spring}
          className={cn(
            "group flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors",
            barakah
              ? "border-gold/50 bg-gold/10 text-gold glow-gold-sm premium-shine"
              : "border-border bg-card/50 text-mist hover:text-pearl",
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Barakah
        </motion.button>
        {barakah && (
          <motion.button
            onClick={cycleBarakahIntensity}
            whileTap={tap}
            transition={transitions.spring}
            aria-label={`Barakah intensity: ${barakahIntensity}. Tap to cycle.`}
            title={`Intensity: ${barakahIntensity}`}
            className="rounded-full border border-gold/40 bg-gold/5 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold/90 transition-colors hover:text-gold"
          >
            {barakahIntensity === "subtle" ? "S" : barakahIntensity === "standard" ? "M" : "L"}
          </motion.button>
        )}
        <motion.div whileTap={tap} transition={transitions.spring}>
          <Link
            to="/notifications"
            aria-label={hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications"}
            className="relative grid h-9 w-9 place-items-center rounded-full border border-border bg-card/50 text-mist transition-colors hover:text-pearl"
          >
            <Bell className="h-4 w-4" />
            {hasUnread && (
              <span className="absolute right-1.5 top-1.5 grid min-h-[14px] min-w-[14px] place-items-center rounded-full bg-emerald-glow px-1 text-[9px] font-bold leading-none text-onyx shadow-[0_0_8px_var(--emerald-glow)]">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>
        </motion.div>
      </div>
    </header>
  );
}
