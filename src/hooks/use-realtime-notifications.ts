import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type NotificationRow = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
};

/**
 * Subscribes to the current user's notifications row inserts and surfaces
 * them as in-app toasts. MVP-related notifications also invalidate caches
 * so award/revoke UI reacts immediately across the app.
 */
export function useRealtimeNotifications() {
  const qc = useQueryClient();
  const userIdRef = useRef<string | null>(null);
  const seen = useRef<Set<string>>(new Set());

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    const subscribe = async () => {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id ?? null;
      if (!uid || cancelled) return;
      if (userIdRef.current === uid && channel) return;
      userIdRef.current = uid;

      channel = supabase
        .channel(`notifications:${uid}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${uid}`,
          },
          (payload) => {
            const n = payload.new as NotificationRow;
            if (!n || seen.current.has(n.id)) return;
            seen.current.add(n.id);

            const isMvp = n.type === "mvp_award" || n.type === "mvp_revoked";
            const isWeather = n.type === "weather_alert";
            const flavor =
              n.type === "mvp_award"
                ? toast.success
                : n.type === "mvp_revoked"
                  ? toast.warning
                  : isWeather
                    ? toast.warning
                    : toast;

            // Strip internal dedup prefix from weather alerts before display
            // (titles are stored as `weather:<sessionId>:<tone> · <visible>`).
            const displayTitle = isWeather
              ? n.title.replace(/^weather:[^·]*·\s*/, "")
              : n.title;

            flavor(displayTitle, {
              description: n.body ?? undefined,
              duration: isMvp || isWeather ? 8000 : 5000,
              action: n.link
                ? {
                    label: "View",
                    onClick: () => {
                      if (typeof window !== "undefined") {
                        window.location.assign(n.link!);
                      }
                    },
                  }
                : undefined,
            });

            // Refresh anything award-related so XP, rankings, history,
            // recap, and session banners all reflect the change live.
            if (isMvp) {
              qc.invalidateQueries({ queryKey: ["mvp-awards"] });
              qc.invalidateQueries({ queryKey: ["mvp-history"] });
              qc.invalidateQueries({ queryKey: ["rewards"] });
              qc.invalidateQueries({ queryKey: ["xp-feed"] });
              qc.invalidateQueries({ queryKey: ["achievements-rewards"] });
            }
            qc.invalidateQueries({ queryKey: ["notifications"] });
          },
        )
        .subscribe();
    };

    void subscribe();

    const { data: authSub } = supabase.auth.onAuthStateChange((_e, session) => {
      const nextId = session?.user?.id ?? null;
      if (nextId !== userIdRef.current) {
        if (channel) supabase.removeChannel(channel);
        channel = null;
        userIdRef.current = null;
        if (nextId) void subscribe();
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
      if (channel) supabase.removeChannel(channel);
    };
  }, [qc]);
}
