// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from "vitest";
const h=vi.hoisted(()=>({from:vi.fn(),staff:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from}}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:h.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
import {readOrderOperationalTimeline} from "@/lib/store/order-operational-timeline.server";
import {mergeOperationalEvents} from "@/lib/store/order-operational-timeline";
import timelineTool from "@/lib/mcp/tools/store-get-order-timeline";
vi.mock("@/lib/mcp/tools/_staff",()=>({STORE_ROLES:["admin","store_manager"],requireStaff:vi.fn(async(ctx:any)=>ctx.isAuthenticated()?{ok:true,userId:ctx.getUserId()}:{ok:false,code:"unauthenticated",error:"Sign in"}),guardStaffError:(g:any)=>({isError:true,structuredContent:{error:{code:g.code}}})}));
const order="00000000-0000-4000-8000-000000000001",payment="00000000-0000-4000-8000-000000000002",refund="00000000-0000-4000-8000-000000000003";
let records:Record<string,any>,fail:string,counts:Record<string,number>;
function query(t:string){const data=records[t]??[];const result={data,error:t===fail?{message:"offline"}:null,count:counts[t]??(Array.isArray(data)?data.length:1)};const q:any={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>result,then:(resolve:any)=>Promise.resolve(result).then(resolve)};return q;}
beforeEach(()=>{vi.clearAllMocks();fail="";counts={};h.staff.mockResolvedValue([]);h.from.mockImplementation(query);records={orders:{id:order,created_at:"2026-01-01T00:00:00Z",status:"pending_review",payment_mode:"sandbox",carrier:null,tracking_number:null},payments:[{id:payment,order_id:order,created_at:"2026-01-01T01:00:00Z",provider:"duitnow",provider_ref:"private-receipt-path",status:"pending",amount_cents:1000,currency:"MYR"}],refund_requests:[{id:refund,order_id:order,status:"processing",amount_cents:200,created_at:"2026-01-01T02:00:00Z",settled_at:null,restock_requested:false}],store_audit_log:[{id:"audit",entity_id:order,created_at:"2026-01-01T03:00:00Z",after:{status:"packed",secret:"private-field"}}]};});
describe("038 independent order operational records",()=>{
 it("denies unprivileged access before querying",async()=>{h.staff.mockRejectedValueOnce(Error("forbidden"));await expect(readOrderOperationalTimeline(order,{order_id:order})).rejects.toThrow("forbidden");expect(h.from).not.toHaveBeenCalled();});
 it("preserves sandbox and separates receipt from approval, refund from settlement, tracking from delivery",async()=>{const v=await readOrderOperationalTimeline(order,{order_id:order});expect(v).toMatchObject({payment_mode:"sandbox",order_state:"pending_review",payment_states:[{state:"pending",manual_evidence_present:true}],refund_states:[{state:"processing",settled_at:null}],fulfillment:{provider_delivery_verified:false}});expect(v.events.find(x=>x.source==="payment")?.state).toBe("attempt_created");expect(JSON.stringify(v)).not.toMatch(/private-receipt-path|private-field/);});
 it("reports source failure instead of fabricating empty state",async()=>{fail="refund_requests";await expect(readOrderOperationalTimeline(order,{order_id:order})).rejects.toThrow(/not all be verified/);});
 it("refuses count clipping, duplicate and wrong-order children",async()=>{counts.payments=2;await expect(readOrderOperationalTimeline(order,{order_id:order})).rejects.toThrow(/not all be verified/);counts={};records.payments=[records.payments[0],records.payments[0]];await expect(readOrderOperationalTimeline(order,{order_id:order})).rejects.toThrow(/not all be verified/);records.payments=[{...records.payments[0],order_id:refund}];await expect(readOrderOperationalTimeline(order,{order_id:order})).rejects.toThrow(/not all be verified/);});
 it("unknown recorded mode stays unknown and truncated source is explicit",async()=>{records.orders.payment_mode=null;const v=await readOrderOperationalTimeline(order,{order_id:order,limit:1});expect(v.payment_mode).toBe("unknown");expect(v.truncated).toBe(true);expect(v.events).toHaveLength(1);});
 it("executes the actual MCP handler without disclosing evidence paths",async()=>{
  const ctx={isAuthenticated:()=>true,getUserId:()=>order} as any;
  const result=await timelineTool.handler({order_id:order,limit:10},ctx);
  expect(result).toMatchObject({structuredContent:{result:{order_id:order,payment_mode:"sandbox",payment_states:[{manual_evidence_present:true}]}}});
  expect(JSON.stringify(result)).not.toContain("private-receipt-path");
  h.from.mockClear();
  expect(await timelineTool.handler({order_id:order,limit:10},{isAuthenticated:()=>false} as any)).toMatchObject({isError:true});
  expect(h.from).not.toHaveBeenCalled();
 });
 it("sorts timestamps chronologically across offsets",()=>{const a={source:"order" as const,id:"a",state:"created",at:"2026-01-01T10:00:00+08:00",amount_cents:null,currency:null},b={...a,id:"b",at:"2026-01-01T03:00:00Z"};expect(mergeOperationalEvents([a,b],2,false).events[0].id).toBe("b");});
});
