import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { authBoot } from "@/lib/auth-boot";

/** Realtime carries invalidation signals, not trusted order state. */
export function useAdminOrderDetailRealtime(id: string, actor: string | null, revision: number, authorized: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!actor || !authorized || !id) return;
    let stopped = false;
    const current = () => {
      const state = authBoot.getState();
      return !stopped && state.authConfirmed && state.user?.id === actor && state.actorRevision === revision;
    };
    if (!current()) return;
    const refresh = () => {
      if (!current()) return;
      void qc.invalidateQueries({ queryKey: ["admin-order-detail", id, actor, revision], exact: true });
      void qc.invalidateQueries({ queryKey: ["admin-orders"] });
    };
    const cleanup = createSafeChannel("admin-order-detail:" + id + ":" + revision, (channel) => {
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: "id=eq." + id }, refresh)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "payments", filter: "order_id=eq." + id }, refresh)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "payments", filter: "order_id=eq." + id }, refresh);
    }, (status) => { if (status === "SUBSCRIBED") refresh(); });
    return () => { stopped = true; cleanup(); };
  }, [id, actor, revision, authorized, qc]);
}
