import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { safeRemoveChannel, safeSubscribe } from "@/integrations/supabase/safe-channel";
import {
  mergeSupportThreadProfiles,
  type SupportProfile,
  type SupportThreadIdentityRow,
} from "@/lib/support-thread-identity";

export function useAdminSupportThreads(enabled: boolean) {
  const [threads, setThreads] = useState<SupportThreadIdentityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const load = async (background = false) => {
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

        if (cancelled) return;
        setThreads(mergeSupportThreadProfiles(rawRows, profiles));
        setError(null);
      } catch {
        if (cancelled) return;
        setError("Support threads could not be loaded. No messages or account data were changed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    const channel = supabase
      .channel("admin-support-threads")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_threads" }, () => {
        void load(true);
      });
    safeSubscribe(channel);

    return () => {
      cancelled = true;
      safeRemoveChannel(channel);
    };
  }, [enabled, reloadVersion]);

  return {
    threads,
    loading,
    error,
    retry: () => setReloadVersion((version) => version + 1),
  };
}
