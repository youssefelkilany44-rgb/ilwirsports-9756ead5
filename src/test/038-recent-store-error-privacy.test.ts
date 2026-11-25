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
import canonical from "@/lib/mcp/tools/store-get-recent-errors";
import legacy from "@/lib/mcp/tools/admin-get-recent-store-errors";
import {recentStoreErrorOutput} from "@/lib/mcp/tools/_recent-store-errors";
import {z} from "zod";
const row={id:"11111111-1111-4111-8111-111111111111",message:"Payment failed for person@example.test, token=secret-marker",route:"/product/private-slug?email=person@example.test",source:"person@example.test",created_at:"2026-11-25T03:00:00+08:00",last_seen_at:"2026-11-25T03:01:00+08:00",occurrences:2};
const ctx={} as ToolContext;
beforeEach(()=>{
 vi.clearAllMocks();h.role.mockResolvedValue({ok:true,userId:"admin"});
 h.from.mockReturnValue({select:h.select});h.select.mockReturnValue({or:h.or});h.or.mockReturnValue({order:h.order});
 h.order.mockReturnValue({order:h.order,limit:h.limit});
 h.limit.mockResolvedValue({data:[row],error:null});
});
describe("shared store error privacy",()=>{
 it("denies unauthorized caller before any service-role read",async()=>{
  h.role.mockResolvedValueOnce({ok:false,code:"forbidden"});
  expect(await canonical.handler({limit:25},ctx)).toMatchObject({isError:true});
  expect(h.from).not.toHaveBeenCalled();
 });
 it("projects both canonical and compatible name through the same bounded non-reflective authority",async()=>{
  for(const tool of [canonical,legacy]){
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
  h.limit.mockResolvedValueOnce({data:[row,{...row,id:"22222222-2222-4222-8222-222222222222"}],error:null});
  const result=await canonical.handler({limit:1},ctx);
  expect(result.structuredContent).toMatchObject({has_more:true,errors:[{id:row.id}]});
 });
 it("fails closed on backend and malformed result instead of reflecting error data",async()=>{
  h.limit.mockResolvedValueOnce({data:null,error:{message:"secret-marker"}});
  const result=await canonical.handler({limit:25},ctx);
  expect(result).toMatchObject({isError:true});expect(JSON.stringify(result)).not.toContain("secret-marker");
  h.limit.mockResolvedValueOnce({data:[{...row,id:"invalid"}],error:null});
  expect(await canonical.handler({limit:25},ctx)).toMatchObject({isError:true});
 });
});
