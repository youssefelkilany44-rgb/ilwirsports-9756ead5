import { beforeEach, describe, expect, it, vi } from "vitest";
const h=vi.hoisted(()=>({responses:{} as Record<string,unknown>,send:vi.fn(),writes:[] as Array<{table:string,value:unknown}>}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:(table:string)=>{
 let responseKey=table;
 const chain={select:()=>chain,is:()=>chain,order:()=>chain,limit:()=>chain,eq:()=>chain,maybeSingle:()=>chain,
 insert:(value:unknown)=>{h.writes.push({table,value});responseKey=table+":insert";return chain;},
 update:(value:unknown)=>{h.writes.push({table,value});responseKey=table+":update";return chain;},
 then:(resolve:(v:unknown)=>unknown)=>Promise.resolve(h.responses[responseKey]??{data:null,error:null}).then(resolve)};
 return chain;
},auth:{admin:{getUserById:vi.fn()}}}}));
vi.mock("@/lib/email/send.server",()=>({sendTransactionalEmailServer:h.send}));
import {drainWishlistAlerts} from "@/lib/wishlist-alerts.server";
describe("wishlist dispatcher fails closed",()=>{
 beforeEach(()=>{h.writes.length=0;h.send.mockReset();h.responses={
 wishlist_alert_events:{data:[{id:1,kind:"price_drop",product_id:"p",variant_id:null,old_value:1000,new_value:900,event_key:"e"}],error:null},
 products:{data:{id:"p",slug:"kit",title:"Kit",price_cents:900,currency:"MYR",status:"published",is_active:true,catalog_visible:true},error:null},
 wishlists:{data:[{id:"w",user_id:null,guest_email:"test@example.invalid",alert_prefs:{price_drop:true},unsubscribe_token:"test"}],count:1,error:null},
 suppressed_emails:{data:null,error:null}};});
 it("does not send or acknowledge on suppression lookup failure",async()=>{h.responses.suppressed_emails={data:null,error:{message:"unavailable"}};expect((await drainWishlistAlerts()).failed).toBe(1);expect(h.send).not.toHaveBeenCalled();expect(h.writes).toHaveLength(0);});
 it("does not send or acknowledge a truncated audience",async()=>{h.responses.wishlists={data:[],count:1,error:null};expect((await drainWishlistAlerts()).failed).toBe(1);expect(h.send).not.toHaveBeenCalled();expect(h.writes).toHaveLength(0);});
 it("does not report queue outage as an empty success",async()=>{h.responses.wishlist_alert_events={data:null,error:{message:"unavailable"}};expect((await drainWishlistAlerts()).failed).toBe(1);expect(h.send).not.toHaveBeenCalled();});
 it("requires a successful idempotent claim",async()=>{h.responses["wishlist_alert_log:insert"]={error:{code:"XX000"}};expect((await drainWishlistAlerts()).failed).toBe(1);expect(h.send).not.toHaveBeenCalled();expect(h.writes.some(w=>w.table==="wishlist_alert_events")).toBe(false);});
});
