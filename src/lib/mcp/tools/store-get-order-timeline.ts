import { defineTool } from "@lovable.dev/mcp-js";
import { orderTimelineInput,orderTimelineResult } from "@/lib/store/order-operational-timeline";
import { requireStaff,guardStaffError,STORE_ROLES } from "./_staff";
import { jsonResult,errorResult } from "./_admin";
export default defineTool({name:"store_get_order_timeline",title:"Read order operational timeline and independent states",
 description:"Staff only. Recorded order environment, payment attempts, refund request and settlement state, order status transitions, entitlement/note/delivery job creation. No raw customer contact, receipt paths or bank data. Bounded current records, not a complete event stream; tracking is not proof of delivery.",
 inputSchema:orderTimelineInput.shape,outputSchema:{result:orderTimelineResult},
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireStaff(ctx,STORE_ROLES);if(!g.ok)return guardStaffError(g);
 try{const m=await import("@/lib/store/order-operational-timeline.server");return jsonResult(await m.readOrderOperationalTimeline(g.userId,input),"result");}
 catch{return errorResult("Order operational timeline unavailable.","read_failed");}}
});
