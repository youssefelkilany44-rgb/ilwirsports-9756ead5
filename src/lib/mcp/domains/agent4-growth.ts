import brainInsights from "../tools/store-get-brain-insights";
import wishlistHealth from "../tools/store-get-wishlist-alert-health";
import brainFinance from "../tools/store-get-brain-finance";
import emailCampaign from "../tools/store-manage-email-campaign";
import emailReceipts from "../tools/store-list-email-campaigns";
import articleSkills from "../tools/store-get-article-skills";
import reconcileChannel from "../tools/store-reconcile-channel-prices";
import listWorkflowRuns from "../tools/store-list-workflow-runs";
import manageWorkflow from "../tools/store-manage-workflow";
// Structural registration contract v1; Agent 01 owns shared index/manifest integration.
export const agent4GrowthModule = {
  domain: "ai_operations",
  version: "1.0.0",
  tools: [
    {tool:wishlistHealth,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent4",version:"1.0.0",description:"Read durable wishlist queue and sanitized delivery receipt health",workflow:"wishlist_alert_health"},
    {tool:brainInsights,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent4",version:"1.0.0",description:"Shared Store Brain segmented weekly insight reader",workflow:"brain_insights"},
    {tool:emailCampaign,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"irreversible_write",confirmation:"signed_one_use",idempotency:"single_use_token",ownerLane:"agent4",version:"1.0.0",description:"Preview, approve and cancel consented email campaigns",workflow:"email_campaign_control"},
    {tool:emailReceipts,domain:"ai_operations",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent4",version:"1.0.0",description:"Read aggregate email campaign outcomes",workflow:"email_campaign_receipts"},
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
