import { z } from "zod";
export const triggers = ["daily", "weekly", "product.published"] as const;
export const actions = ["catalog_snapshot", "article_snapshot", "article_research"] as const;
export const conditions = ["always", "product_public"] as const;
const config = z.object({
  name: z.string().trim().min(1).max(100),
  trigger: z.enum(triggers),
  condition: z.enum(conditions),
  actions: z.array(z.enum(actions)).min(1).max(4),
});
const version = z.object({ id: z.string().uuid(), version: z.number().int().positive() });
export const workflowCommand = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z.object({ op: z.literal("create"), request_id: z.string().uuid(), body: config }),
  z.object({ op: z.literal("edit"), request_id: z.string().uuid(), body: config.merge(version) }),
  z.object({ op: z.literal("activate"), request_id: z.string().uuid(), body: version }),
  z.object({ op: z.literal("pause"), request_id: z.string().uuid(), body: version }),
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
};
export type WorkflowInventory = {
  workflows: WorkflowRow[];
  runs: WorkflowRun[];
  dead_letters: number;
  runs_complete: boolean;
  runtime_enabled?: boolean;
};
export function validateConfig(c: WorkflowConfig): boolean {
  return (
    c.trigger === "product.published" ||
    (c.condition === "always" && !c.actions.includes("article_research"))
  );
}
