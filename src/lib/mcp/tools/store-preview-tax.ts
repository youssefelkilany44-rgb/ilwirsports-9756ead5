import { defineTool } from "@lovable.dev/mcp-js";
import { CommerceQuoteRequestSchema } from "@/lib/commerce-quote.functions";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult } from "./_admin";

export default defineTool({
  name:"store_preview_tax",title:"Preview current tax policy on an authoritative guest quote",
  description:"Staff only. Resolves a real current guest quote for provided variants and shipping country, validates the current explicit tax policy, and returns policy version, currency, tax and quote total. No order or payment. The current policy adds no separate tax charge; it is not a declaration of legal tax liability. Unapproved rates are not accepted.",
  inputSchema:CommerceQuoteRequestSchema.shape,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireStaff(ctx,STORE_ROLES);
    if(!guard.ok)return guardStaffError(guard);
    try{
      const {previewCurrentTax}=await import("@/lib/store/tax-policy-preview.server");
      return jsonResult(await previewCurrentTax(guard.userId,input),"result");
    }catch{return errorResult("Tax preview unavailable. Check selected variants, quantities, shipping and eligibility.","quote_unavailable");}
  }
});
