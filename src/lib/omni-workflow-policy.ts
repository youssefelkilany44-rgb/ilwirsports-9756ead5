import { z } from "zod";
export const triggers = [
  "daily",
  "weekly",
  "product.published",
  "product.updated",
  "product.unpublished",
  "price.changed",
  "inventory.changed",
  "inventory.replenished",
  "order.created",
  "order.paid",
  "order.refunded",
  "payment.updated",
  "refund.settled",
  "entitlement.granted",
  "entitlement.revoked",
] as const;
export const actions = [
  "catalog_snapshot",
  "article_snapshot",
  "article_research",
  "inventory_snapshot",
  "price_parity_snapshot",
  "order_ledger_snapshot",
  "article_job_snapshot",
] as const;
export const conditions = ["always", "product_public"] as const;
const config = z.object({
  name: z.string().trim().min(1).max(100),
  trigger: z.enum(triggers),
  condition: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
});
const version = z.object({ id: z.string().uuid(), version: z.number().int().positive() });
export const workflowHistoryFilter = z
  .object({
    workflow_id: z.string().uuid().optional(),
    run_id: z.string().uuid().optional(),
    state: z
      .enum(["queued", "retry_wait", "completed", "skipped", "cancelled", "dead_letter"])
      .optional(),
    before_created_at: z.string().datetime({ offset: true }).optional(),
    before_id: z.string().uuid().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.before_created_at) === Boolean(v.before_id), {
    message: "Both cursor fields are required",
  });
export const workflowCommand = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list"), body: workflowHistoryFilter.optional() }),
  z.object({ op: z.literal("create"), request_id: z.string().uuid(), body: config }),
  z.object({ op: z.literal("edit"), request_id: z.string().uuid(), body: config.merge(version) }),
  z.object({ op: z.literal("activate"), request_id: z.string().uuid(), body: version }),
  z.object({ op: z.literal("pause"), request_id: z.string().uuid(), body: version }),
  z.object({
    op: z.literal("retry"),
    request_id: z.string().uuid(),
    body: z.object({ id: z.string().uuid() }),
  }),
  z.object({
    op: z.literal("acknowledge"),
    request_id: z.string().uuid(),
    body: z.object({ id: z.string().uuid() }),
  }),
  z.object({
    op: z.literal("budget"),
    request_id: z.string().uuid(),
    body: z.object({
      version: z.number().int().positive(),
      daily_attempt_limit: z.number().int().min(1).max(500),
      max_per_tick: z.number().int().min(1).max(20),
    }),
  }),
  z.object({
    op: z.literal("test"),
    request_id: z.string().uuid(),
    body: version.extend({ product_id: z.string().uuid().optional() }),
  }),
  z.object({
    op: z.literal("cancel"),
    request_id: z.string().uuid(),
    body: z.object({ id: z.string().uuid() }),
  }),
]);
export type WorkflowCommand = z.infer<typeof workflowCommand>;
export type WorkflowConfig = z.infer<typeof config>;
export type WorkflowRow = {
  id: string;
  name: string;
  trigger_kind: WorkflowConfig["trigger"];
  condition_kind: WorkflowConfig["condition"];
  actions: WorkflowConfig["actions"];
  state: "draft" | "active" | "paused";
  version: number;
  updated_at: string;
};
export type WorkflowRun = {
  id: string;
  workflow_id: string;
  state: string;
  attempts: number;
  test_mode: boolean;
  last_error: string | null;
  failed_action: string | null;
  attempt_history: unknown[];
  next_attempt_at: string;
  steps: unknown[];
  created_at: string;
  retry_of: string | null;
  acknowledged_at: string | null;
  workflow_version: number;
};
export type WorkflowInventory = {
  workflows: WorkflowRow[];
  runs: WorkflowRun[];
  dead_letters: number;
  runs_complete: boolean;
  runtime_enabled?: boolean;
  next_cursor: { before_created_at: string; before_id: string } | null;
  unacknowledged_failures: number;
  budget: { version: number; daily_attempt_limit: number; max_per_tick: number };
  attempts_today: number;
};
export function validateConfig(c: WorkflowConfig): boolean {
  if (
    c.condition === "product_public" &&
    ![
      "product.published",
      "product.updated",
      "price.changed",
      "inventory.changed",
      "inventory.replenished",
    ].includes(c.trigger)
  )
    return false;
  if (
    c.actions.includes("article_research") &&
    !["product.published", "product.updated"].includes(c.trigger)
  )
    return false;
  return true;
}
