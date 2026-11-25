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
export type WorkflowMutationCommand = Exclude<WorkflowCommand, { op: "list" }>;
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

// The existing receipt RPC returns the original saved result, not the command
// body or the workflow's current row. Validate its full shape and every input
// field represented by that result before claiming the signed command ran.
const receiptTime = z.string().datetime({ offset: true });
const receiptId = z.string().uuid();
const savedWorkflow = z.object({
  id: receiptId,
  name: z.string().min(1).max(100),
  trigger_kind: z.enum(triggers),
  condition_kind: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
  state: z.enum(["draft", "active", "paused"]),
  version: z.number().int().positive(),
  active_since: receiptTime.nullable(),
  dispatch_checked_at: receiptTime.nullable(),
  updated_at: receiptTime,
});
const savedRun = z.object({
  id: receiptId,
  workflow_id: receiptId,
  workflow_version: z.number().int().positive(),
  event_key: z.string().min(1).max(500),
  source_event_key: z.string().max(500).nullable(),
  product_id: receiptId.nullable(),
  retry_of: receiptId.nullable(),
  condition_kind: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
  test_mode: z.boolean(),
  state: z.enum(["queued", "retry_wait", "completed", "skipped", "cancelled", "dead_letter"]),
  attempts: z.number().int().min(0).max(3),
  next_attempt_at: receiptTime,
  steps: z.array(z.unknown()).max(4),
  last_error: z.string().max(100).nullable(),
  failed_action: z.enum(actions).nullable(),
  attempt_history: z.array(z.unknown()).max(3),
  created_at: receiptTime,
  finished_at: receiptTime.nullable(),
  acknowledged_at: receiptTime.nullable(),
});
const savedBudget = z.object({
  singleton: z.literal(true),
  daily_attempt_limit: z.number().int().min(1).max(500),
  max_per_tick: z.number().int().min(1).max(20),
  version: z.number().int().positive(),
  updated_at: receiptTime,
});
export type WorkflowSavedReceipt =
  | z.infer<typeof savedWorkflow>
  | z.infer<typeof savedRun>
  | z.infer<typeof savedBudget>;
export type WorkflowReceiptCheck =
  | { ok: true; receipt: WorkflowSavedReceipt }
  | { ok: false; code: "workflow_receipt_unavailable" | "idempotency_conflict" };

const sameId = (left: string | null, right: string | null) =>
  left?.toLowerCase() === right?.toLowerCase();

export function validateWorkflowCommandReceipt(
  command: WorkflowMutationCommand,
  value: unknown,
): WorkflowReceiptCheck {
  const invalid = { ok: false, code: "workflow_receipt_unavailable" } as const;
  const conflict = { ok: false, code: "idempotency_conflict" } as const;
  if (command.op === "budget") {
    const result = savedBudget.safeParse(value);
    if (!result.success) return invalid;
    const r = result.data;
    return r.version === command.body.version + 1 &&
      r.daily_attempt_limit === command.body.daily_attempt_limit &&
      r.max_per_tick === command.body.max_per_tick
      ? { ok: true, receipt: r }
      : conflict;
  }
  if (["create", "edit", "activate", "pause"].includes(command.op)) {
    const result = savedWorkflow.safeParse(value);
    if (!result.success) return invalid;
    const r = result.data;
    if (
      !validateConfig({
        name: r.name,
        trigger: r.trigger_kind,
        condition: r.condition_kind,
        actions: r.actions,
      })
    )
      return invalid;
    if (command.op === "create" || command.op === "edit") {
      if (
        r.name !== command.body.name ||
        r.trigger_kind !== command.body.trigger ||
        r.condition_kind !== command.body.condition ||
        JSON.stringify(r.actions) !== JSON.stringify(command.body.actions)
      )
        return conflict;
      if (command.op === "create") {
        return r.version === 1 && r.state === "draft" && r.active_since === null
          ? { ok: true, receipt: r }
          : conflict;
      }
      return sameId(r.id, command.body.id) &&
        r.version === command.body.version + 1 &&
        r.state !== "active"
        ? { ok: true, receipt: r }
        : conflict;
    }
    if (command.op === "activate" || command.op === "pause") {
      return sameId(r.id, command.body.id) &&
        r.version === command.body.version + 1 &&
        r.state === (command.op === "activate" ? "active" : "paused") &&
        (command.op !== "activate" || r.active_since !== null)
        ? { ok: true, receipt: r }
        : conflict;
    }
    return invalid;
  }
  const result = savedRun.safeParse(value);
  if (!result.success) return invalid;
  const r = result.data;
  if (command.op === "cancel")
    return sameId(r.id, command.body.id) && r.state === "cancelled" && r.finished_at !== null
      ? { ok: true, receipt: r }
      : conflict;
  if (command.op === "acknowledge")
    return sameId(r.id, command.body.id) && r.state === "dead_letter" && r.acknowledged_at !== null
      ? { ok: true, receipt: r }
      : conflict;
  if (
    r.state !== "queued" ||
    r.attempts !== 0 ||
    r.steps.length !== 0 ||
    r.attempt_history.length !== 0 ||
    r.last_error !== null ||
    r.failed_action !== null ||
    r.finished_at !== null ||
    r.acknowledged_at !== null
  )
    return conflict;
  if (command.op === "retry")
    return sameId(r.retry_of, command.body.id) &&
      r.event_key.toLowerCase() === `retry:${command.body.id.toLowerCase()}`
      ? { ok: true, receipt: r }
      : conflict;
  if (command.op === "test")
    return sameId(r.workflow_id, command.body.id) &&
      r.workflow_version === command.body.version &&
      sameId(r.product_id, command.body.product_id ?? null) &&
      r.test_mode &&
      r.retry_of === null &&
      r.source_event_key === null &&
      r.event_key.startsWith("test:") &&
      receiptId.safeParse(r.event_key.slice(5)).success
      ? { ok: true, receipt: r }
      : conflict;
  return invalid;
}

const storedCommandReceipt = z.discriminatedUnion("state", [
  z.object({ state: z.literal("not_found") }).strict(),
  z
    .object({
      state: z.literal("recorded"),
      request_id: receiptId,
      operation: z.enum([
        "create",
        "edit",
        "activate",
        "pause",
        "test",
        "retry",
        "cancel",
        "acknowledge",
        "budget",
      ]),
      receipt: z.unknown(),
    })
    .strict(),
]);
export function inspectStoredWorkflowCommandReceipt(
  command: WorkflowMutationCommand,
  value: unknown,
):
  | { state: "not_found" }
  | { state: "recorded"; receipt: WorkflowSavedReceipt }
  | { state: "invalid"; code: "workflow_receipt_unavailable" | "idempotency_conflict" } {
  const result = storedCommandReceipt.safeParse(value);
  if (!result.success) return { state: "invalid", code: "workflow_receipt_unavailable" };
  const r = result.data;
  if (r.state === "not_found") return r;
  if (!sameId(r.request_id, command.request_id) || r.operation !== command.op)
    return { state: "invalid", code: "idempotency_conflict" };
  const checked = validateWorkflowCommandReceipt(command, r.receipt);
  return checked.ok
    ? { state: "recorded", receipt: checked.receipt }
    : { state: "invalid", code: checked.code };
}
