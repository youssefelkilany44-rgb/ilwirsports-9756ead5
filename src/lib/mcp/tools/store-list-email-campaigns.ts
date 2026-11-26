import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import {
  listMarketingCampaignReceipts,
  emailCampaignListSchema,
} from "@/lib/email/marketing-campaign-control.server";
export default defineTool({
  name: "store_list_email_campaigns",
  title: "Marketing: list approved email campaigns and receipts",
  description:
    "Admin only. Bounded aggregate campaign receipts, no recipient contact information. Provider acceptance is not inbox delivery. Null counts mean no approval receipt; ambiguous attempts are not automatically retried.",
  inputSchema: { limit: z.number().int().min(1).max(50).default(20) },
  outputSchema: { email_campaigns: emailCampaignListSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(await listMarketingCampaignReceipts(limit), "email_campaigns");
    } catch {
      return errorResult("Email campaign receipts unavailable.", "email_campaign_read_unavailable");
    }
  },
});
