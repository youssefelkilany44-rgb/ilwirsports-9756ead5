/** Admin-only, read-only view of the autonomous article publisher. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";

export const getArticleAgentStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin((context as { userId: string }).userId);
    const [runs, recent, signals] = await Promise.all([
      supabaseAdmin.from("article_agent_runs" as never)
        .select("id,run_day,kind,status,claimed_at,finished_at,detail")
        .order("claimed_at", { ascending: false }).limit(24),
      supabaseAdmin.from("articles")
        .select("id,slug,title,status,updated_at,metadata,product_id")
        .contains("metadata", { article_agent: "product" })
        .order("updated_at", { ascending: false }).limit(20),
      supabaseAdmin.from("gsc_snapshots")
        .select("captured_for,clicks,impressions,source")
        .order("captured_for", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return {
      ledgerAvailable: !runs.error,
      ledgerError: runs.error ? "Agent ledger is not installed or unavailable." : null,
      // A table read alone cannot prove the deployed pg_cron job is active.
      schedulerVerified: false,
      runs: (runs.data ?? []) as Array<{
        id: string; run_day: string; kind: string; status: string;
        claimed_at: string; finished_at: string | null; detail: string | null;
      }>,
      articles: (recent.data ?? []).map((r) => {
        const meta = (r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata))
          ? r.metadata as Record<string, unknown> : {};
        return {
          id: r.id, slug: r.slug, title: r.title, status: r.status, updated_at: r.updated_at,
          autopilot_status: typeof meta.autopilot_status === "string" ? meta.autopilot_status : null,
          sourceLinked: Boolean(r.product_id),
        };
      }),
      gsc: signals.data ?? null,
      checkedAt: new Date().toISOString(),
    };
  });
