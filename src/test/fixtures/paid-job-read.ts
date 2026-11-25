import type { z } from "zod";
import type { BackgroundJobsResult, paidDeliveryJobRow } from "@/lib/store/background-jobs";
export const CHECKED_AT = "2026-11-25T06:00:00.000Z";
export function paidJobRow(index = 1, patch: Partial<z.infer<typeof paidDeliveryJobRow>> = {}) {
  return {
    id: `11111111-1111-4111-8111-${index.toString(16).padStart(12, "0")}`,
    kind: "buyer_receipt" as const,
    status: "accepted" as const,
    attempts: 1,
    created_at: "2026-11-25T05:00:00.123456Z",
    next_attempt_at: "2026-11-25T05:01:00Z",
    lease_until: null,
    last_error: null,
    ...patch,
  };
}
export function paidJobPage(patch: Partial<BackgroundJobsResult> = {}): BackgroundJobsResult {
  return {
    schema_version: "1.0",
    family: "paid_delivery",
    source: "store_paid_delivery_jobs",
    scope: "paid_delivery_jobs_only",
    returned: 1,
    limit: 25,
    has_more: false,
    next_before: null,
    checked_at: CHECKED_AT,
    worker_execution_verified: false,
    provider_delivery_verified: false,
    note: "Recorded job evidence only.",
    jobs: [
      {
        id: paidJobRow().id,
        kind: "buyer_receipt",
        recorded_status: "accepted",
        attempts: 1,
        created_at: paidJobRow().created_at,
        next_attempt_at: paidJobRow().next_attempt_at,
        lease_expires_at: null,
        lease_observation: "not_recorded",
        diagnostic_recorded: false,
      },
    ],
    ...patch,
  };
}
