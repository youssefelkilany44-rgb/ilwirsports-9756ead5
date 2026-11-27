import { defineTool } from "@lovable.dev/mcp-js";
import {
  operationalAuditInput,
  operationalAuditPage,
  readOperationalAuditPage,
  validateOperationalAuditWindow,
} from "@/lib/store/operational-audit.server";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "store_get_audit_log",
  title: "Read redacted store operational audit metadata",
  description:
    "Admin or super admin only. Read selected persisted operational audit receipts from the existing store audit log, using a required explicit date window of at most 31 days and bounded keyset pages. Optional action/entity filters are allowlisted. Returns receipt ID, timestamp, action and entity only, never raw snapshots, actor or target identities. Not a complete audit ledger or proof of current state.",
  inputSchema: operationalAuditInput.shape,
  outputSchema: { result: operationalAuditPage },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const parsed = operationalAuditInput.safeParse(input);
    if (!parsed.success || !validateOperationalAuditWindow(parsed.data)) {
      return errorResult(
        "Use a valid date window of at most 31 days, supported filters and a valid continuation cursor.",
        "invalid_input",
      );
    }
    try {
      return jsonResult(
        await readOperationalAuditPage(supabaseServiceRole(), parsed.data),
        "result",
      );
    } catch {
      return errorResult("Could not verify selected store audit receipts.", "read_failed");
    }
  },
});
