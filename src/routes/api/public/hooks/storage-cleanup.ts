// Daily storage cleanup endpoint — called by pg_cron.
// 1. Scans buckets and inserts new orphan candidates (7-day grace).
// 2. Hard-deletes anything whose grace has elapsed.
// All deletes are logged in storage_cleanup_audit for forensics.
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const MAX_DELETES_PER_RUN = 500;

export const Route = createFileRoute("/api/public/hooks/storage-cleanup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        const started = Date.now();

        // 1. Collect new candidates.
        const { error: collectErr } = await supabaseAdmin.rpc(
          "storage_collect_orphans",
        );
        if (collectErr) {
          return Response.json(
            { ok: false, stage: "collect", error: collectErr.message },
            { status: 500 },
          );
        }

        // 2. Fetch due-for-purge rows.
        const { data: due, error: dueErr } = await supabaseAdmin.rpc(
          "storage_due_for_purge",
          { _limit: MAX_DELETES_PER_RUN },
        );
        if (dueErr) {
          return Response.json(
            { ok: false, stage: "due", error: dueErr.message },
            { status: 500 },
          );
        }

        const rows = (due ?? []) as Array<{
          id: string;
          bucket: string;
          path: string;
        }>;

        // Group paths by bucket for batched storage.remove().
        const byBucket = new Map<string, { ids: string[]; paths: string[] }>();
        for (const r of rows) {
          const slot = byBucket.get(r.bucket) ?? { ids: [], paths: [] };
          slot.ids.push(r.id);
          slot.paths.push(r.path);
          byBucket.set(r.bucket, slot);
        }

        let deleted = 0;
        let failed = 0;

        for (const [bucket, slot] of byBucket) {
          const { error: rmErr } = await supabaseAdmin.storage
            .from(bucket)
            .remove(slot.paths);
          if (rmErr) {
            // Mark each row with the error so it's retried next run.
            for (const id of slot.ids) {
              await supabaseAdmin.rpc("storage_mark_purged", {
                _id: id,
                _error: rmErr.message,
              });
              failed++;
            }
            continue;
          }
          for (const id of slot.ids) {
            await supabaseAdmin.rpc("storage_mark_purged", {
              _id: id,
            });
            deleted++;
          }
        }

        return Response.json({
          ok: true,
          deleted,
          failed,
          candidates_due: rows.length,
          ms: Date.now() - started,
        });
      },
    },
  },
});
