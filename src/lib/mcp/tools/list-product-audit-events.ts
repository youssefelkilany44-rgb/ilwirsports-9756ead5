import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { auditCursorInput, productAuditPageSchema, readProductAuditPage, validateAuditRead } from "../product-audit-read.server";

export default defineTool({
  name: "list_product_audit_events",
  title: "List product audit events",
  description: "Admin only. Read selected persisted product audit receipts with safe details, newest first. Bounded keyset pagination; not a complete mutation ledger or proof of publication.",
  inputSchema: {
    product_id:z.string().uuid(), limit:z.number().int().min(1).max(500).default(100), before:auditCursorInput,
  },
  outputSchema:{events:productAuditPageSchema},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async({product_id,limit,before},ctx)=>{
    const guard=await requireAdmin(ctx);
    if(!guard.ok)return guardError(guard);
    const options={product_id,limit:limit??100,before};
    const invalid=validateAuditRead(options);
    if(invalid)return errorResult("Invalid audit cursor.",invalid);
    try{return jsonResult(await readProductAuditPage(supabaseServiceRole(),options),"events");}
    catch{return errorResult("Could not verify product audit receipts.","read_failed");}
  },
});
