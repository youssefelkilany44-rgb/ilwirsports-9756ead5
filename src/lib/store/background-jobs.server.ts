import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import {
  auditPageFilter,
  decodeAuditPageCursor,
  encodeAuditPageCursor,
} from "@/lib/mcp/tools/_audit-page-cursor";
import {
  backgroundJobsInput,
  backgroundJobsResult,
  paidDeliveryJobRow,
  projectPaidDeliveryJob,
  type BackgroundJobsResult,
} from "./background-jobs";

export async function readStoreBackgroundJobs(
  actorId: string,
  raw: unknown,
): Promise<BackgroundJobsResult> {
  // Both UI and MCP callers recheck current admin authority on every page.
  try {
    await assertAdmin(actorId);
  } catch {
    // A failed role transport must not expose database details through the UI wrapper.
    throw new Error("Admin access required");
  }
  const input = backgroundJobsInput.parse(raw ?? {});
  const cursor = input.before ? decodeAuditPageCursor(input.before) : null;
  if (input.before && !cursor) throw new Error("BACKGROUND_JOBS_CURSOR_INVALID");
  try {
    let query = supabaseAdmin
      .from("store_paid_delivery_jobs")
      .select("id,kind,status,attempts,created_at,next_attempt_at,lease_until,last_error")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(input.limit + 1);
    if (cursor) query = query.or(auditPageFilter(cursor));
    const { data, error } = await query;
    if (error) throw new Error("BACKGROUND_JOBS_UNAVAILABLE");
    const parsed = paidDeliveryJobRow
      .array()
      .max(input.limit + 1)
      .safeParse(data);
    if (
      !parsed.success ||
      new Set(parsed.data.map((row) => row.id.toLowerCase())).size !== parsed.data.length
    )
      throw new Error("BACKGROUND_JOBS_INVALID");
    const checkedAt = new Date();
    const page = parsed.data.slice(0, input.limit);
    const hasMore = parsed.data.length > input.limit;
    return backgroundJobsResult.parse({
      schema_version: "1.0",
      family: "paid_delivery",
      source: "store_paid_delivery_jobs",
      scope: "paid_delivery_jobs_only",
      jobs: page.map((row) => projectPaidDeliveryJob(row, checkedAt)),
      returned: page.length,
      limit: input.limit,
      has_more: hasMore,
      next_before: hasMore ? encodeAuditPageCursor(page[page.length - 1]) : null,
      checked_at: checkedAt.toISOString(),
      worker_execution_verified: false,
      provider_delivery_verified: false,
      note:
        "Only paid-order message jobs are covered. States, attempts and timestamps are persisted fields. " +
        "Creation time is not a status-transition time. Lease expiry is observed at checked_at, not a worker heartbeat. " +
        "Recorded provider acceptance is not delivery proof. Other job families and global job totals are not included.",
    });
  } catch (error) {
    if (error instanceof Error && error.message === "BACKGROUND_JOBS_INVALID") throw error;
    throw new Error("BACKGROUND_JOBS_UNAVAILABLE");
  }
}
