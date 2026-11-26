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
const config = z
  .object({
    name: z.string().trim().min(1).max(100),
    trigger: z.enum(triggers),
    condition: z.enum(conditions),
    actions: z.array(z.enum(actions)).min(1).max(4),
  })
  .strict();
const version = z.object({ id: z.string().uuid(), version: z.number().int().positive() }).strict();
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
  z.object({ op: z.literal("list"), body: workflowHistoryFilter.optional() }).strict(),
  z.object({ op: z.literal("create"), request_id: z.string().uuid(), body: config }).strict(),
  z
    .object({ op: z.literal("edit"), request_id: z.string().uuid(), body: config.merge(version) })
    .strict(),
  z.object({ op: z.literal("activate"), request_id: z.string().uuid(), body: version }).strict(),
  z.object({ op: z.literal("pause"), request_id: z.string().uuid(), body: version }).strict(),
  z
    .object({
      op: z.literal("retry"),
      request_id: z.string().uuid(),
      body: z.object({ id: z.string().uuid() }).strict(),
    })
    .strict(),
  z
    .object({
      op: z.literal("acknowledge"),
      request_id: z.string().uuid(),
      body: z.object({ id: z.string().uuid() }).strict(),
    })
    .strict(),
  z
    .object({
      op: z.literal("budget"),
      request_id: z.string().uuid(),
      body: z
        .object({
          version: z.number().int().positive(),
          daily_attempt_limit: z.number().int().min(1).max(500),
          max_per_tick: z.number().int().min(1).max(20),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      op: z.literal("test"),
      request_id: z.string().uuid(),
      body: version.extend({ product_id: z.string().uuid().optional() }).strict(),
    })
    .strict(),
  z
    .object({
      op: z.literal("cancel"),
      request_id: z.string().uuid(),
      body: z.object({ id: z.string().uuid() }).strict(),
    })
    .strict(),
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

// Result contracts describe persisted records, never execution promises.
const count = z.number().int().nonnegative().safe();
export const workflowRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  trigger_kind: z.enum(triggers),
  condition_kind: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
  state: z.enum(["draft", "active", "paused"]),
  version: z.number().int().positive(),
  updated_at: z.string().datetime({ offset: true }),
});
const runState = z.enum([
  "queued",
  "retry_wait",
  "completed",
  "skipped",
  "cancelled",
  "dead_letter",
]);
const stepReceipt = z.object({
  action: z.enum(actions),
  result: z.record(z.string(), z.union([z.string(), count, z.boolean(), z.null()])),
  observed_at: z.string().datetime({ offset: true }),
});
const attemptReceipt = z.object({
  attempt: z.number().int().min(1).max(3),
  failed_action: z.enum(actions).nullable(),
  at: z.string().datetime({ offset: true }),
  outcome: z.literal("rolled_back"),
});
export const workflowRunSchema = z.object({
  id: z.string().uuid(),
  workflow_id: z.string().uuid(),
  state: runState,
  attempts: z.number().int().min(0).max(3),
  test_mode: z.boolean(),
  last_error: z.string().nullable(),
  failed_action: z.enum(actions).nullable(),
  attempt_history: z.array(attemptReceipt).max(3),
  next_attempt_at: z.string().datetime({ offset: true }),
  steps: z.array(stepReceipt).max(4),
  created_at: z.string().datetime({ offset: true }),
  retry_of: z.string().uuid().nullable(),
  acknowledged_at: z.string().datetime({ offset: true }).nullable(),
  workflow_version: z.number().int().positive(),
  product_id: z.string().uuid().nullable(),
  event_key: z.string().max(100),
  source_event_key: z.string().max(100).nullable(),
  condition_kind: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
  finished_at: z.string().datetime({ offset: true }).nullable(),
});
export const workflowBudgetSchema = z.object({
  version: z.number().int().positive(),
  daily_attempt_limit: z.number().int().min(1).max(500),
  max_per_tick: z.number().int().min(1).max(20),
});
export const workflowInventorySchema = z
  .object({
    workflows: z.array(workflowRowSchema).max(50),
    runs: z.array(workflowRunSchema).max(50),
    dead_letters: count,
    runs_complete: z.boolean(),
    next_cursor: z
      .object({
        before_created_at: z.string().datetime({ offset: true }),
        before_id: z.string().uuid(),
      })
      .nullable(),
    unacknowledged_failures: count,
    budget: workflowBudgetSchema,
    attempts_today: count,
    runtime_enabled: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.runs_complete === (v.next_cursor === null) && v.unacknowledged_failures <= v.dead_letters,
  );
export const workflowMutationReceiptSchema = z.union([
  workflowRowSchema,
  workflowRunSchema,
  workflowBudgetSchema,
]);
export const workflowCommandReceiptSchema = z.union([
  z.object({ state: z.literal("not_found") }),
  z.object({
    state: z.literal("recorded"),
    request_id: z.string().uuid(),
    operation: z.enum([
      "create",
      "edit",
      "activate",
      "pause",
      "test",
      "cancel",
      "retry",
      "acknowledge",
      "budget",
    ]),
    receipt: workflowMutationReceiptSchema,
  }),
]);
export const workflowReadResultSchema = z.union([
  workflowInventorySchema,
  workflowCommandReceiptSchema,
]);
export const workflowManageResultSchema = z.union([
  z.object({
    mode: z.literal("preview"),
    command: workflowCommand,
    confirm_token: z.string(),
    expires_in_seconds: z.literal(900),
    note: z.string(),
  }),
  z.object({
    request_id: z.string().uuid(),
    receipt: workflowMutationReceiptSchema,
    note: z.string(),
  }),
]);
