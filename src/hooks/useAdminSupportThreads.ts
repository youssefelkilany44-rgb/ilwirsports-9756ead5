import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { safeRemoveChannel, safeSubscribe } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import {
  mergeSupportThreadProfiles,
  type SupportProfile,
  type SupportThreadIdentityRow,
} from "@/lib/support-thread-identity";

export function useAdminSupportThreads(enabled: boolean) {
  const uid = useUserId();
  const [threads, setThreads] = useState<SupportThreadIdentityRow[]>([]);
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    if (!enabled || !uid) return;
    let cancelled = false;
    let latestRequest = 0;
    setThreads([]);
    setLoading(true);

    const load = async (background = false) => {
      const requestId = ++latestRequest;
      if (!background) setLoading(true);
      try {
        const { data, error: threadError } = await supabase
          .from("support_threads")
          .select("id,user_id,last_message_at,admin_unread_count,status")
          .order("last_message_at", { ascending: false });
        if (threadError) throw threadError;

        const rawRows = (data ?? []) as SupportThreadIdentityRow[];
        const userIds = [...new Set(rawRows.map((row) => row.user_id).filter(Boolean))];
        let profiles: SupportProfile[] = [];
        if (userIds.length > 0) {
          const { data: profileRows, error: profileError } = await supabase
            .from("profiles")
            .select("id,display_name,username")
            .in("id", userIds);
          if (profileError) throw profileError;
          profiles = (profileRows ?? []) as SupportProfile[];
        }

        if (cancelled || requestId !== latestRequest) return;
        setThreads(mergeSupportThreadProfiles(rawRows, profiles));
        setOwnerUid(uid);
        setError(null);
      } catch {
        if (cancelled || requestId !== latestRequest) return;
        setError("Support threads could not be loaded. No messages or account data were changed.");
      } finally {
        if (!cancelled && requestId === latestRequest) setLoading(false);
      }
    };

    void load();
    // Production support_threads is not in supabase_realtime. Staff support
    // notifications ARE published with recipient-only SELECT RLS. Combine
    // immediate notice-driven refresh with an app-visible fallback so missing
    // a push/reconnect never leaves the admin inbox stale until page reload.
    const refreshIfVisible = () => { if (!document.hidden) void load(true); };
    const channel = supabase
      .channel(`admin-support-owned-notifications-${uid}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications",
        filter: `user_id=eq.${uid}`,
      }, (payload) => {
        if ((payload.new as { type?: unknown } | undefined)?.type === "support_message") {
          refreshIfVisible();
        }
      });
    safeSubscribe(channel);
    const timer = window.setInterval(refreshIfVisible, 15_000);
    window.addEventListener("focus", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      safeRemoveChannel(channel);
    };
  }, [enabled, uid, reloadVersion]);

  return {
    // Mask prior staff data synchronously during A→B and sign-out transitions;
    // clearing in useEffect alone would leave one render of A data visible.
    threads: enabled && ownerUid === uid ? threads : [],
    loading: loading || (enabled && !!uid && ownerUid !== uid),
    error: enabled && ownerUid === uid ? error : null,
    retry: () => setReloadVersion((version) => version + 1),
  };
}
