import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostToolResult } from "@/lib/session-host-ops.server";
import { hostSetPaymentQr } from "@/lib/session-payment-ops.server";

export default defineTool({
  name: "host_set_payment_qr",
  title: "Host: set the fee / DuitNow QR on my session",
  description:
    "Host (or admin) only. Set or change a session's per-player fee (fee_myr) and/or its DuitNow payment QR (payment_qr_url from host_upload_payment_qr). A paid session must always keep a verified QR — removing the QR while a fee is set, or setting a fee with no QR, is refused. The fee is locked once the session has started. Use dry_run=true to preview.",
  inputSchema: {
    session_id: z.string().uuid(),
    fee_myr: z.number().min(0).max(1000).optional(),
    payment_qr_url: z.string().url().max(2048).nullable().optional(),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostSetPaymentQr(ctx, input), "session_payment"),
});
