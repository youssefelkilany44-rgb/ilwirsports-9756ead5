import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { auditCursorInput, auditTimeInput, productAuditExportSchema, readProductAuditPage, exportProductAuditPage, validateAuditRead } from "../product-audit-read.server";

export default defineTool({
  name:"export_product_audit_csv",
  title:"Export product audit trail as CSV",
  description:"Admin only. Export selected persisted product audit receipts, safe details, and receipt IDs as CSV. One page capped at 500 rows; reuse date filters and next_before to continue. Not a complete mutation ledger.",
  inputSchema:{
    product_id:z.string().uuid(),from:auditTimeInput,to:auditTimeInput,
    limit:z.number().int().min(1).max(5000).default(500),before:auditCursorInput,
  },
  outputSchema:{export:productAuditExportSchema},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async({product_id,from,to,limit,before},ctx)=>{
    const guard=await requireAdmin(ctx);
    if(!guard.ok)return guardError(guard);
    const options={product_id,from,to,limit:limit??500,before};
    const invalid=validateAuditRead(options);
    if(invalid)return errorResult("Invalid audit cursor or date range.",invalid);
    try{
      const page=await readProductAuditPage(supabaseServiceRole(),options);
      return jsonResult(exportProductAuditPage(page,from,to),"export");
    }catch{return errorResult("Could not verify product audit export.","read_failed");}
  },
});
