import brainFinance from "../tools/store-get-brain-finance";
import articleSkills from "../tools/store-get-article-skills";
import reconcileChannel from "../tools/store-reconcile-channel-prices";
import listWorkflowRuns from "../tools/store-list-workflow-runs";
import manageWorkflow from "../tools/store-manage-workflow";
// Structural registration contract v1; Agent 01 owns shared index/manifest integration.
export const agent4GrowthModule = {
  domain: "ai_operations",
  version: "1.0.0",
  tools: [
    {tool:articleSkills,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent4",version:"1.0.0",description:"Inspect executable editorial skills and review receipts",workflow:"article_skills"},
    {tool:reconcileChannel,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent4",version:"1.0.0",description:"Reconcile explicitly mapped channel snapshots and preview Google Merchant ProductInputs",workflow:"channel_reconciliation"},
    {
      tool: brainFinance,
      domain: "ai_operations",
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      ownerLane: "agent4",
      version: "1.0.0",
      description: "Reconciled finance and registered repeat buyer cohorts",
      workflow: "brain_finance",
    },
    {
      tool: listWorkflowRuns,
      domain: "ai_operations",
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      ownerLane: "agent4",
      version: "1.0.0",
      description: "Inspect workflow run receipts",
      workflow: "workflow_history",
    },
    {
      tool: manageWorkflow,
      domain: "ai_operations",
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "reversible_write",
      confirmation: "signed_one_use",
      idempotency: "operation_key",
      ownerLane: "agent4",
      version: "1.0.0",
      description: "Manage allow-listed workflow definitions and test runs",
      workflow: "workflow_control",
    },
  ],
} as const;
