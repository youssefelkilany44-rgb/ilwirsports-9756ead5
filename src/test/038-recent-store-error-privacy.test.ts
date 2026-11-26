// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import type {ToolContext} from "@lovable.dev/mcp-js";
const h=vi.hoisted(()=>({role:vi.fn(),from:vi.fn(),select:vi.fn(),or:vi.fn(),order:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/mcp/tools/_admin",()=>({
 requireAdmin:h.role,guardError:()=>({isError:true,content:[]}),
 supabaseServiceRole:()=>({from:h.from}),
 jsonResult:(data:unknown)=>({structuredContent:data,content:[{type:"text",text:JSON.stringify(data)}]}),
 errorResult:(message:string,code:string)=>({isError:true,structuredContent:{message,code},content:[{type:"text",text:message}]}),
}));
import legacy from "@/lib/mcp/tools/admin-get-recent-store-errors";
import {recentStoreErrorOutput} from "@/lib/mcp/tools/_recent-store-errors";
import {z} from "zod";
const row={id:"11111111-1111-4111-8111-111111111111",message:"Payment failed for person@example.test, token=secret-marker",route:"/product/private-slug?email=person@example.test",source:"person@example.test",created_at:"2026-11-25T03:00:00+08:00",last_seen_at:"2026-11-25T03:01:00+08:00",occurrences:2};
const ctx={} as ToolContext;
beforeEach(()=>{
 vi.clearAllMocks();h.role.mockResolvedValue({ok:true,userId:"admin"});
 h.from.mockReturnValue({select:h.select});h.select.mockReturnValue({or:h.or});h.or.mockReturnValue({order:h.order});
 h.order.mockReturnValue({order:h.order,limit:h.limit});
 h.limit.mockResolvedValue({data:[row],error:null,count:1});
});
describe("shared store error privacy",()=>{
 it("denies unauthorized caller before any service-role read",async()=>{
  h.role.mockResolvedValueOnce({ok:false,code:"forbidden"});
  expect(await legacy.handler({limit:25},ctx)).toMatchObject({isError:true});
  expect(h.from).not.toHaveBeenCalled();
 });
 it("projects the existing registered tool through a bounded non-reflective authority",async()=>{
  for(const tool of [legacy]){
   const result=await tool.handler({limit:25},ctx);
   const data=z.object(recentStoreErrorOutput).parse(result.structuredContent);
   expect(data.errors[0]).toMatchObject({id:row.id,route:"/product/:id",source:"other",occurrences:2});
   expect(data.errors[0].message).not.toContain("person");
   const text=JSON.stringify(result);
   for(const value of ["private-slug","person@example.test","secret-marker"])expect(text).not.toContain(value);
   expect(data.has_more).toBe(false);
  }
  expect(h.from).toHaveBeenCalledWith("client_errors");
  expect(h.or.mock.calls[0][0]).toContain("route.eq./admin/store");
  expect(h.or.mock.calls[0][0]).not.toContain("%store%");
  expect(h.limit).toHaveBeenCalledWith(26);
 });
 it("signals bounded results without claiming zero beyond sample",async()=>{
  h.limit.mockResolvedValueOnce({data:[row,{...row,id:"22222222-2222-4222-8222-222222222222"}],error:null,count:2});
  const result=await legacy.handler({limit:1},ctx);
  expect(result.structuredContent).toMatchObject({has_more:true,errors:[{id:row.id}]});
 });
 it("refuses silently clipped or uncounted results",async()=>{
  h.limit.mockResolvedValueOnce({data:[row],error:null,count:30});
  expect(await legacy.handler({limit:25},ctx)).toMatchObject({isError:true});
  h.limit.mockResolvedValueOnce({data:[row],error:null,count:null});
  expect(await legacy.handler({limit:25},ctx)).toMatchObject({isError:true});
 });
 it("fails closed on backend and malformed result instead of reflecting error data",async()=>{
  h.limit.mockResolvedValueOnce({data:null,error:{message:"secret-marker"}});
  const result=await legacy.handler({limit:25},ctx);
  expect(result).toMatchObject({isError:true});expect(JSON.stringify(result)).not.toContain("secret-marker");
  h.limit.mockResolvedValueOnce({data:[{...row,id:"invalid"}],error:null,count:1});
  expect(await legacy.handler({limit:25},ctx)).toMatchObject({isError:true});
 });
});
