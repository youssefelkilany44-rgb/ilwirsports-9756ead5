import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser,errorResult } from "./_admin";
import { notification,notificationGroup,checkedCustomerResult } from "./_customer-read-contracts";
import { bucketFor,safeNotificationLink,notificationScanLimit,type Bucket } from "./_notification-contracts";
const rawNotification=notification.omit({deep_link:true});
const outputSchema={
  unread_count:z.number().int().nonnegative(),unread_count_complete:z.boolean(),
  groups:z.object({sessions:notificationGroup,clubs:notificationGroup,rewards:notificationGroup,payments_orders:notificationGroup,other:notificationGroup}).strict(),
  recent:z.array(notification).max(10),next_action:z.string(),
};
export default defineTool({
  name:"get_my_notifications_summary",
  title:"Ask ILWIR: my notifications summary",
  description:"Own unread notifications grouped by sessions, clubs, rewards, and payments/orders, with safe same-origin deep links. Counts are bounded; unread_count_complete=false means the displayed count is a lower bound, not the full total.",
  inputSchema:{},outputSchema,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(_input,ctx)=>{
    const uid=ctx.getUserId();
    if(!ctx.isAuthenticated()||!uid)return errorResult("Please sign in to ILWIR first.","unauthenticated");
    const sb=supabaseForUser(ctx);
    const fields="id,type,title,body,link,read_at,created_at";
    const [recentResult,unreadResult]=await Promise.all([
      sb.from("notifications").select(fields).eq("user_id",uid).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(10),
      sb.from("notifications").select(fields).eq("user_id",uid).is("read_at",null).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(notificationScanLimit+1),
    ]);
    if(recentResult.error||unreadResult.error)return errorResult("Could not load notifications.","notifications_read_failed");
    const recent=rawNotification.array().safeParse(recentResult.data);
    const unread=rawNotification.array().safeParse(unreadResult.data);
    if(!recent.success||!unread.success||unread.data.some(n=>n.read_at!==null))return errorResult("Could not verify notifications.","backend_contract_error");
    const project=(n:z.infer<typeof rawNotification>)=>{
      const safe=safeNotificationLink(n.link,n.type);
      return {...n,link:n.link===null?null:safe,deep_link:safe};
    };
    const groupFor=(b:Bucket):z.infer<typeof notificationGroup>=>({count:0,items:[],mark_read_hint:"Use explicit item ids for fixed selection, or call mark_notifications_read with bucket='"+b+"'."});
    const groups:Record<Bucket,z.infer<typeof notificationGroup>>={sessions:groupFor("sessions"),clubs:groupFor("clubs"),rewards:groupFor("rewards"),payments_orders:groupFor("payments_orders"),other:groupFor("other")};
    for(const item of unread.data){
      const group=groups[bucketFor(item.type)];group.count++;
      if(group.items.length<5)group.items.push(project(item));
    }
    const count=unread.data.length,complete=count<=notificationScanLimit;
    return checkedCustomerResult(outputSchema,{
      unread_count:count,unread_count_complete:complete,groups,recent:recent.data.map(project),
      next_action:!complete?"At least "+count+" unread; open Notifications for the full list or mark a bounded batch.":count===0?"You're all caught up.": "You have "+count+" unread. Open a deep_link or mark notifications read.",
    });
  },
});
