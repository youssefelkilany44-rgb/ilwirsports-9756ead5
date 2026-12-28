import { useEffect, useRef, type MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Bot } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { acquireUserRealtimeHub } from "@/integrations/supabase/user-realtime-hub";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { runCircularWaveTransition } from "@/hooks/use-theme";
import { hapticBarakah } from "@/lib/haptics";
import { MembershipHeaderChip } from "@/components/membership/MembershipEntry";
import { StaffLensToggle } from "@/components/staff/StaffLensToggle";

type AccessRequestRealtimeRow = {
  id?: string;
  status?: "approved" | "rejected" | string;
  session_id?: string;
};

type NotificationRealtimeRow = {
  id?: string;
  opened_at?: string | null;
  title?: string | null;
  body?: string | null;
  url?: string | null;
};

export function TopBar() {
  const { barakah, toggleBarakah } = useApp();
  const { user, authConfirmed } = useAuth();
  const { t } = useI18n();
  const qc = useQueryClient();
  // Live unread count from the shared ["unread-notifications", uid] query.
  // Freshness comes from the realtime hub invalidating that key — no
  // pathname/focus/visibility recounts here (each one cost 2 exact COUNTs).
  const { count: liveUnread } = useUnreadNotifications();

  const unreadCount = liveUnread;
  const hasUnread = unreadCount > 0;

  // Realtime: toast the player when the host approves/declines any of their
  // access requests, regardless of which page they're on. Filtered by user_id
  // so the channel stays cheap and we never leak other users' updates.
  // (session_access_requests is NOT a notifications table — it keeps its own
  // channel via createSafeChannel.)
  const seenRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!user?.id) return;
    return createSafeChannel(`tb-access:${user.id}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_access_requests",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const next = payload?.new as AccessRequestRealtimeRow | undefined;
          if (!next?.id || !next.status) return;
          if (seenRef.current.get(next.id) === next.status) return;
          seenRef.current.set(next.id, next.status);
          if (next.status === "approved") {
            toast.success("Access approved", {
              description: "Tap to open the session.",
              action: {
                label: "Open",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign(`/sessions/${next.session_id}`);
                  }
                },
              },
              cancel: {
                label: "View requests",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign("/notifications#accessRequests");
                  }
                },
              },
            });
          } else if (next.status === "rejected") {
            toast.error("Access declined", {
              description: "The host declined your request.",
              action: {
                label: "View requests",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign("/notifications");
                  }
                },
              },
            });
          }
          qc.invalidateQueries({ queryKey: ["my-access-requests"] });
          qc.invalidateQueries({
            queryKey: ["my-access-request", next.session_id, user.id],
          });
        },
      ),
    );
  }, [user?.id, qc]);

  // Realtime: bump the bell badge + toast when a new notification_history row
  // is written for this user (push delivery, in-app campaign, etc.). Consumes
  // the shared per-user hub — no dedicated channel of its own.
  useEffect(() => {
    if (!user?.id) return;
    const { hub, release } = acquireUserRealtimeHub(user.id);
    const onHistoryInsert = (payload: { new: Record<string, unknown> }) => {
      const row = payload?.new as NotificationRealtimeRow | undefined;
      if (!row?.id || row.opened_at) return;
      if (row.title || row.body) {
        const url = row.url;
        toast(row.title || "New notification", {
          description: row.body || undefined,
          action: url
            ? {
                label: "Open",
                onClick: () => {
                  if (typeof window !== "undefined") {
                    window.location.assign(url);
                  }
                },
              }
            : undefined,
        });
      }
    };
    hub.onHistoryInsert.add(onHistoryInsert);
    return () => {
      hub.onHistoryInsert.delete(onHistoryInsert);
      release();
    };
  }, [user?.id]);

  return (
    <header
      className="sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-border/60 bg-background/92 px-3 py-2.5 backdrop-blur-md transform-gpu sm:px-5 sm:py-3"
      style={{ willChange: "transform", contain: "layout paint style" }}
    >
      {/* tinted hairline that follows the active tab accent */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -bottom-px h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--tab-accent) 60%, transparent), transparent)",
        }}
      />
      <Link to="/" className="tap-44 -my-1 flex min-h-11 min-w-11 items-center gap-2 shrink-0">
        <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-emerald">
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </div>

        <div className="min-w-0 leading-none">
          <p className="truncate font-display text-[15px] font-bold tracking-[0.18em] text-pearl">
            ILWIR
          </p>
          <p className="hidden text-[9px] uppercase tracking-[0.3em] text-mist sm:block">
            No Ego. Just ILWIR.
          </p>
        </div>
      </Link>

      {/* Command rail: grouped Lens/Pro/Barakah + polished bell */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        {authConfirmed && !user && (
          <Link
            to="/login"
            data-testid="topbar-sign-in"
            className="inline-flex min-h-[44px] items-center rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-glow transition-colors hover:bg-emerald-core/25"
          >
            {t("common.signIn")}
          </Link>
        )}
        <div className="flex items-center gap-1 rounded-full border border-border/60 bg-card/40 px-1 py-1 sm:gap-1.5 sm:px-1.5">
          <StaffLensToggle />
          <MembershipHeaderChip />
          <motion.button
            onClick={(e: MouseEvent<HTMLButtonElement>) => {
              hapticBarakah();
              const rect = e.currentTarget.getBoundingClientRect();
              const isKeyboard = e.clientX === 0 && e.clientY === 0;
              const x = isKeyboard ? Math.round(rect.left + rect.width / 2) : e.clientX;
              const y = isKeyboard ? Math.round(rect.top + rect.height / 2) : e.clientY;
              runCircularWaveTransition({
                apply: () => toggleBarakah({ x, y }),
                origin: { clientX: x, clientY: y },
                duration: 1150,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              });
            }}
            aria-pressed={barakah}
            aria-label={barakah ? "Barakah mode on" : "Toggle Barakah mode"}
            whileTap={tap}
            transition={transitions.spring}
            className={cn(
              "tap-44 -my-1.5 cursor-pointer group flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-[0.18em]",
              barakah
                ? "border-gold/50 bg-gold/10 text-gold glow-gold-sm premium-shine"
                : "border-transparent bg-transparent text-mist hover:text-pearl",
            )}
          >
            <DiamondIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Barakah</span>
          </motion.button>
        </div>
        {/* tabIndex={-1}: the wrapper exists only for the press animation, and
            the inner <Link> is already focusable with its own tap-44 hit area.
            Without this, framer-motion makes the wrapper a focusable 36px box —
            a duplicate tab stop that is itself under the 44px minimum. */}
        {authConfirmed && !user ? null : (
        <motion.div tabIndex={-1} whileTap={tap} transition={transitions.spring}>
          <Link
            to="/notifications"
            aria-label={hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications"}
            title={hasUnread ? `${unreadCount} unread` : "Notifications"}
            className={cn(
              "tap-44 relative grid h-9 w-9 shrink-0 place-items-center rounded-full border bg-gradient-to-b from-card/80 to-card/40 backdrop-blur-md transition-colors",
              hasUnread
                ? "border-gold/50 text-gold shadow-[0_0_14px_-4px_rgba(212,175,55,0.6)]"
                : "border-border/70 text-mist hover:text-pearl",
            )}
          >
            <Bell className="h-4 w-4" />
            {hasUnread && (
              <>
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full bg-gold/40 motion-safe:animate-ping"
                />
                <span className="absolute -right-0.5 -top-0.5 grid min-h-[16px] min-w-[16px] place-items-center rounded-full border border-onyx/80 bg-gradient-to-b from-gold to-amber-500 px-1 text-[9px] font-black leading-none text-onyx shadow-[0_2px_8px_rgba(212,175,55,0.55)]">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              </>
            )}
          </Link>
        </motion.div>
        )}
      </div>
    </header>
  );
}
