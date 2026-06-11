import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Outcome = {
  source: "notification" | "payment";
  id: string;
  user_id: string | null;
  at: string;
  category: string | null;
  status: string;
  detail: string | null;
};

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

export const listAuthorizationOutcomes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: { limit?: number; category?: string; userId?: string }) => i ?? {},
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const limit = Math.max(1, Math.min(data.limit ?? 50, 200));

    let ndq = context.supabase
      .from("notification_deliveries")
      .select("id,user_id,sent_at,category,skipped_reason,priority,dedup_key")
      .order("sent_at", { ascending: false })
      .limit(limit);
    if (data.category) ndq = ndq.eq("category", data.category as any);
    if (data.userId) ndq = ndq.eq("user_id", data.userId);

    let palq = context.supabase
      .from("payment_audit_logs")
      .select("id,payment_id,actor_id,action,previous_status,new_status,reason,created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (data.userId) palq = palq.eq("actor_id", data.userId);

    const [nd, pal] = await Promise.all([ndq, palq]);
    if (nd.error) throw nd.error;
    if (pal.error) throw pal.error;

    const rows: Outcome[] = [
      ...(nd.data ?? []).map((r: any) => ({
        source: "notification" as const,
        id: r.id,
        user_id: r.user_id,
        at: r.sent_at,
        category: r.category,
        status: r.skipped_reason ? `skipped:${r.skipped_reason}` : "delivered",
        detail: r.dedup_key ?? null,
      })),
      ...(pal.data ?? []).map((r: any) => ({
        source: "payment" as const,
        id: r.id,
        user_id: r.actor_id,
        at: r.created_at,
        category: r.action,
        status: `${r.previous_status ?? "-"} → ${r.new_status ?? "-"}`,
        detail: r.reason ?? null,
      })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));

    return { rows };
  });
