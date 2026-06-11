import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { useAuth } from "@/lib/auth";
import { listMyAccessRequests } from "@/lib/sessions.functions";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";

export function TopBar() {
  const { barakah, toggleBarakah } = useApp();
  const { user } = useAuth();
  const qc = useQueryClient();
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

  // Live unread notification count from notification_history. Seeded from the
  // server on mount, then incremented in realtime as new rows arrive.
  const [liveUnread, setLiveUnread] = useState(0);
  useEffect(() => {
    if (!user?.id) {
      setLiveUnread(0);
      return;
    }
    let cancelled = false;
    (async () => {
      const { count } = await supabase
        .from("notification_history")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .is("opened_at", null);
      if (!cancelled) setLiveUnread(count ?? 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const accessUnread = Array.isArray(notifData)
    ? (notifData as Array<{ status: string }>).filter(
        (r) => r.status === "approved" || r.status === "rejected" || r.status === "pending",
      ).length
    : 0;
  const unreadCount = accessUnread + liveUnread;
  const hasUnread = unreadCount > 0;

  // Realtime: toast the player when the host approves/declines any of their
  // access requests, regardless of which page they're on. Filtered by user_id
  // so the channel stays cheap and we never leak other users' updates.
  const seenRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`tb-access:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_access_requests",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const next = payload?.new;
          if (!next?.id) return;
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
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id, qc]);

  // Realtime: bump the bell badge the moment a new notification_history row
  // is written for this user (push delivery, in-app campaign, etc.).
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`tb-notif:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notification_history",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const row = payload?.new;
          if (!row?.id || row.opened_at) return;
          setLiveUnread((n) => n + 1);
          if (row.title || row.body) {
            toast(row.title || "New notification", {
              description: row.body || undefined,
              action: row.url
                ? {
                    label: "Open",
                    onClick: () => {
                      if (typeof window !== "undefined") {
                        window.location.assign(row.url);
                      }
                    },
                  }
                : undefined,
            });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notification_history",
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          const prev = payload?.old;
          const next = payload?.new;
          if (!next) return;
          // When a notification flips from unread → opened, decrement.
          if (!prev?.opened_at && next.opened_at) {
            setLiveUnread((n) => Math.max(0, n - 1));
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [user?.id]);

  return (
    <header
      className="sticky top-0 z-40 flex items-center justify-between border-b border-border/60 bg-background/92 px-5 py-3 backdrop-blur-md transform-gpu"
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
      <Link to="/" className="flex items-center gap-2">
        <div className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-emerald">
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </div>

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
