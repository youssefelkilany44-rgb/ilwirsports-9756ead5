import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser,errorResult } from "./_admin";
import { checkedCustomerResult } from "./_customer-read-contracts";
import { bucketFor,countSchema,notificationIdentity,notificationScanLimit } from "./_notification-contracts";
import { encodeAuditPageCursor,decodeAuditPageCursor } from "./_audit-page-cursor";
const inputSchema={
  ids:z.array(z.string().uuid()).min(1).max(200).optional(),
  bucket:z.enum(["sessions","clubs","rewards","payments_orders","other","all"]).optional(),
  after:z.string().min(12).max(256).optional(),
};
const InputSchema=z.object(inputSchema).strict().refine(v=>Boolean(v.ids)!==Boolean(v.bucket)&&(!v.after||Boolean(v.bucket)),{message:"Pass exactly one of ids or bucket; after is only for bucket continuation."});
const outputSchema={marked_read:z.number().int().nonnegative(),unread_counts:countSchema,
  selection_complete:z.boolean(),next_after:z.string().nullable(),unread_counts_complete:z.boolean(),next_action:z.string()};
const scanRow=notificationIdentity.extend({created_at:z.string()});
export default defineTool({
  name:"mark_notifications_read",
  title:"Ask ILWIR: mark notifications read",
  description:"Mark own unread notifications by explicit ids OR one bucket (up to 500 scanned and 200 selected per call). For incomplete bucket scans, pass next_after as after with the same bucket to progress. Bucket retries may mark more rows; inspect status before retrying. Explicit ids are preferred for a fixed selection. Read back current observed counts. No cross-account changes.",
  inputSchema,outputSchema,
  annotations:{readOnlyHint:false,idempotentHint:false,openWorldHint:false},
  handler:async(input,ctx)=>{
    const uid=ctx.getUserId();
    if(!ctx.isAuthenticated()||!uid)return errorResult("Please sign in to ILWIR first.","unauthenticated");
    const parsed=InputSchema.safeParse(input);
    if(!parsed.success)return errorResult("Pass exactly one valid set of ids or bucket; after is only for a bucket.","invalid_input");
    const cursor=parsed.data.after?decodeAuditPageCursor(parsed.data.after):null;
    if(parsed.data.after&&!cursor)return errorResult("Invalid notification continuation cursor.","invalid_cursor");
    const sb=supabaseForUser(ctx),now=new Date().toISOString();
    let ids=Array.from(new Set((parsed.data.ids??[]).map(id=>id.toLowerCase()))),selectionComplete=true,nextAfter:string|null=null;
    if(parsed.data.bucket){
      let q=sb.from("notifications").select("id,type,created_at").eq("user_id",uid)
        .is("read_at",null).order("created_at",{ascending:true}).order("id",{ascending:true}).limit(notificationScanLimit+1);
      if(cursor)q=q.or("created_at.gt."+cursor.at+",and(created_at.eq."+cursor.at+",id.gt."+cursor.id+")");
      const {data,error}=await q;
      if(error)return errorResult("Could not load unread notifications.","notifications_read_failed");
      const rows=scanRow.array().safeParse(data);
      if(!rows.success)return errorResult("Could not verify unread notifications.","backend_contract_error");
      const scan=rows.data.slice(0,notificationScanLimit);
      let examined=0;
      for(const row of scan){
        if(ids.length===200)break;
        examined++;
        if(parsed.data.bucket==="all"||bucketFor(row.type)===parsed.data.bucket)ids.push(row.id.toLowerCase());
      }
      selectionComplete=rows.data.length<=notificationScanLimit&&examined===scan.length;
      if(!selectionComplete){
        try{nextAfter=encodeAuditPageCursor(scan[examined-1]);}
        catch{return errorResult("Could not verify the notification continuation cursor.","backend_contract_error");}
      }
    }
    let marked=0;
    if(ids.length){
      const {data,error}=await sb.from("notifications").update({read_at:now})
        .eq("user_id",uid).in("id",ids).is("read_at",null).select("id");
      if(error)return errorResult("Could not confirm the update. Read current notification status before retrying.","notifications_update_failed");
      const updated=z.array(z.object({id:z.string().uuid()}).strict()).safeParse(data);
      if(!updated.success||updated.data.some(n=>!ids.includes(n.id.toLowerCase()))||new Set(updated.data.map(n=>n.id.toLowerCase())).size!==updated.data.length)return errorResult("Update receipt could not be verified. Read notification status before retrying.","readback_unverified");
      marked=updated.data.length;
    }
    const {data,error}=await sb.from("notifications").select("id,type").eq("user_id",uid).is("read_at",null)
      .order("created_at",{ascending:true}).order("id",{ascending:true}).limit(notificationScanLimit+1);
    const readback=notificationIdentity.array().safeParse(data);
    if(error||!readback.success)return errorResult("Marked "+marked+" notification(s), but refreshed counts could not be verified. Read status before retrying.","readback_unverified");
    const counts={sessions:0,clubs:0,rewards:0,payments_orders:0,other:0,total:0};
    for(const row of readback.data){counts[bucketFor(row.type)]++;counts.total++;}
    const complete=counts.total<=notificationScanLimit;
    return checkedCustomerResult(outputSchema,{marked_read:marked,unread_counts:counts,
      selection_complete:selectionComplete,next_after:nextAfter,unread_counts_complete:complete,
      next_action:nextAfter?"Continue the same bucket with next_after, or inspect current status before retrying.":!complete?"At least "+counts.total+" unread; counts are bounded.":counts.total===0?"You're all caught up.":"Still "+counts.total+" unread. Read the summary to see what's left.",
    });
  },
});
