/**
 * Spec037 A10 bounded import retry drain. Cron ONLY; no user-facing route.
 * Uses the project's existing vault-backed cron bearer authorization.
 * No global auto publishing, source price copying, stock changes or paid orders.
 *
 * IMPORTANT: Agent 5 must approve/schedule this endpoint only after the
 * job migration and worker feature flags are live and safety-reviewed.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

export async function handleStoreImportRetries(request: Request): Promise<Response> {
  if (request.method !== "POST") return Response.json({ ok: false, error: "method_not_allowed" }, { status: 405 });
  const unauthorized = await requireCronAuth(request);
  if (unauthorized) return unauthorized;
  const jobs = await import("@/lib/store-import-jobs.server");
  if (!jobs.importJobAutoRetryEnabled()) {
    return Response.json({ ok: false, error: "import_retry_worker_not_enabled" }, { status: 503 });
  }
  try {
    const due = await jobs.listDueImportJobs(2);
    const { processImportUrlDraftJob } = await import("@/lib/product-import.functions");
    const receipts: Array<{ requestId: string; ok: boolean; result: string }> = [];
    for (const job of due) {
      try {
        const outcome = await processImportUrlDraftJob({
          userId: job.actorId, requestId: job.requestId,
          url: job.sourceUrl, preferredExtractor: job.preferredExtractor,
        });
        receipts.push({
          requestId: job.requestId,
          ok: outcome.ok,
          result: outcome.ok ? "private_draft_confirmed" : "retry_not_completed",
        });
      } catch {
        receipts.push({ requestId: job.requestId, ok: false, result: "internal_retry_error" });
      }
    }
    // No raw URL, provider secrets, source content, draft metadata or shopper PII.
    return Response.json({ ok: true, processed: receipts.length, receipts });
  } catch {
    return Response.json({ ok: false, error: "retry_worker_unavailable" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/hooks/store-import-retries")({
  server: {
    handlers: {
      POST: ({ request }) => handleStoreImportRetries(request),
    },
  },
});
