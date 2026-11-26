import { z } from "zod";
import type { supabaseAdmin } from "@/integrations/supabase/client.server";

const claimBatch = z.object({
  state: z.enum(["busy", "claimed"]),
  claims: z
    .array(
      z.object({
        event_id: z.string().uuid(),
        lease_token: z.string().uuid(),
        attempts: z.number().int().min(1).max(3),
      }),
    )
    .max(20),
});
const dispatchReceipt = z.object({
  state: z.enum(["completed", "stale", "lease_lost", "retry_wait", "dead_letter"]),
  event_id: z.string().uuid().optional(),
  aggregate_revision: z.number().int().positive().safe().optional(),
  workflow_runs_enqueued: z.number().int().nonnegative().safe().optional(),
  article_research: z.string().optional(),
  current_revision: z.number().int().positive().safe().optional(),
  event_revision: z.number().int().positive().safe().optional(),
  evidence: z.string().optional(),
  reason: z.string().optional(),
});
const tickReceipt = z.object({
  state: z.enum(["busy", "budget_exhausted", "executed"]),
  enqueued: z.number().int().nonnegative().max(20).optional(),
  attempted: z.number().int().nonnegative().max(20).optional(),
  completed: z.number().int().nonnegative().max(20).optional(),
  failed: z.number().int().nonnegative().max(20).optional(),
  skipped: z.number().int().nonnegative().max(20).optional(),
  attempts_today: z.number().int().nonnegative().safe().optional(),
  daily_attempt_limit: z.number().int().min(1).max(500).optional(),
});
type RpcName =
  | "omni_growth_claim_events"
  | "omni_growth_dispatch_event"
  | "reconcile_article_product_events"
  | "omni_workflow_tick";
type RpcArgs = Record<string, string | number | boolean>;
type ForwardDb = {
  rpc(name: RpcName, args: RpcArgs): PromiseLike<{ data: unknown; error: unknown }>;
};
const legacyReceipt = z.object({
  state: z.enum(["busy", "observed"]),
  receipts: z
    .array(
      z.object({
        event_id: z.string().uuid(),
        product_id: z.string().uuid(),
        outcome: z.enum([
          "research_queued",
          "research_already_exists",
          "article_preserved",
          "source_not_public",
        ]),
      }),
    )
    .max(20),
});

// Hosted authenticated article tick only. No provider calls, no sends, no
// financial changes; dry-run never consumes events or workflow budgets.
export async function runGrowthWorkflowTick(
  db: Pick<typeof supabaseAdmin, "rpc">,
  env: Record<string, string | undefined>,
  dryRun: boolean,
) {
  if (dryRun || env.ILWIR_AGENT_DRY_RUN === "1")
    return { events: { state: "dry_run" }, workflows: { state: "dry_run" } };
  const forward = db as unknown as ForwardDb;
  const canonical = env.ILWIR_OMNI_CANONICAL_EVENTS_ENABLED === "1";
  const legacy = !canonical && env.ILWIR_AGENT_PRODUCT_EVENT_RECONCILIATION === "1";
  let events: unknown = { state: "disabled" };
  if (canonical) {
    try {
      const r = await forward.rpc("omni_growth_claim_events", { p_limit: 20 });
      if (r.error) throw Error("claim_unavailable");
      const batch = claimBatch.parse(r.data);
      if (new Set(batch.claims.map((c) => c.event_id)).size !== batch.claims.length)
        throw Error("duplicate_claim");
      const receipts: unknown[] = [];
      for (const claim of batch.claims) {
        try {
          const d = await forward.rpc("omni_growth_dispatch_event", {
            p_event_id: claim.event_id,
            p_lease_token: claim.lease_token,
          });
          if (d.error) throw Error("dispatch_unavailable");
          const receipt = dispatchReceipt.parse(d.data);
          if (receipt.event_id && receipt.event_id !== claim.event_id)
            throw Error("receipt_mismatch");
          receipts.push({ event_id: claim.event_id, ...receipt });
        } catch {
          receipts.push({ event_id: claim.event_id, state: "unavailable" });
        }
      }
      events = { state: batch.state, source: "canonical_audit_v1", receipts };
    } catch {
      events = { state: "unavailable" };
    }
  } else if (legacy) {
    try {
      const r = await forward.rpc("reconcile_article_product_events", { p_limit: 20 });
      if (r.error) throw Error("events_unavailable");
      events = legacyReceipt.parse(r.data);
    } catch {
      events = { state: "unavailable" };
    }
  }
  let workflows: unknown = { state: "disabled" };
  if (env.ILWIR_OMNI_WORKFLOWS_ENABLED === "1") {
    try {
      const r = await forward.rpc("omni_workflow_tick", {
        p_limit: 20,
        p_legacy_events: !canonical,
        p_events_enabled: canonical || legacy,
      });
      if (r.error) throw Error("tick_unavailable");
      workflows = tickReceipt.parse(r.data);
    } catch {
      workflows = { state: "unavailable" };
    }
  }
  return { events, workflows };
}
