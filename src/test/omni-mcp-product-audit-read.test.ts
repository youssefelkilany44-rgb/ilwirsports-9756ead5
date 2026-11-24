import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import list from "@/lib/mcp/tools/list-product-audit-events";
import csv from "@/lib/mcp/tools/export-product-audit-csv";
import { productAuditPageSchema, productAuditExportSchema, readProductAuditPage } from "@/lib/mcp/product-audit-read.server";
import { encodeAuditPageCursor } from "@/lib/mcp/tools/_audit-page-cursor";
const auth=vi.hoisted(()=>({requireAdmin:vi.fn(),supabaseServiceRole:vi.fn()}));
vi.mock("@/lib/mcp/tools/_admin",async(importOriginal)=>{
  const original=await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {...original,...auth};
});
const pid="11111111-1111-4111-8111-111111111111",actor="22222222-2222-4222-8222-222222222222";
const a="33333333-3333-4333-8333-333333333333",b="33333333-3333-4333-8333-333333333332";
const time="2026-11-24T14:00:00.123456Z";
const row={id:a,created_at:time,actor,action:"mcp.store_update_live_product",entity:"products",entity_id:pid,
  status:"published",price_cents:1234,currency:"MYR",draft_id:a,restored_from:"PRIVATE_VALUE"};
function mockQuery(data:unknown,error:unknown=null,count=Array.isArray(data)?data.length:0){
  const q:any={then:(resolve:any,reject:any)=>Promise.resolve({data,error,count}).then(resolve,reject)};
  for(const method of ["select","in","eq","order","limit","or","gte","lte"])q[method]=vi.fn().mockReturnValue(q);
  const db={from:vi.fn().mockReturnValue(q)};
  auth.supabaseServiceRole.mockReturnValue(db);
  return {q,db};
}
const ctx={} as any;
const callList=(args:Record<string,unknown>)=>list.handler(args as any,ctx) as Promise<any>;
const callCsv=(args:Record<string,unknown>)=>csv.handler(args as any,ctx) as Promise<any>;
beforeEach(()=>{vi.resetAllMocks();auth.requireAdmin.mockResolvedValue({ok:true,userId:actor});});
describe("admin product audit projection and pagination",()=>{
  it("checks authorization before any privileged read in both tools",async()=>{
    auth.requireAdmin.mockResolvedValue({ok:false,code:"forbidden",error:"Denied"});
    expect((await callList({product_id:pid,limit:1})).isError).toBe(true);
    expect((await callCsv({product_id:pid,limit:1})).isError).toBe(true);
    expect(auth.supabaseServiceRole).not.toHaveBeenCalled();
  });
  it("returns typed redacted receipts and exact timestamp plus UUID continuation",async()=>{
    const {q,db}=mockQuery([row],null,2);
    const result=await callList({product_id:pid,limit:1});
    expect(result.isError).not.toBe(true);
    const page=productAuditPageSchema.parse(result.structuredContent.events);
    expect(page).toMatchObject({product_id:pid,count:1,has_more:true,next_before:encodeAuditPageCursor(row),events:[{id:a,after:{status:"published",price_cents:1234,currency:"MYR",draft_id:a}}]});
    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
    expect(db.from).toHaveBeenCalledWith("store_audit_log");
    expect(q.eq).toHaveBeenCalledWith("entity_id",pid);
    expect(q.select).toHaveBeenCalledWith("id,created_at,actor,action,entity,entity_id,draft_id:after->draft_id,new_draft_id:after->new_draft_id,restored_from:after->restored_from,status:after->status,is_active:after->is_active,catalog_visible:after->catalog_visible,price_cents:after->price_cents,currency:after->currency,row_count:after->row_count",{count:"exact"});
    expect(q.order.mock.calls).toEqual([["created_at",{ascending:false}],["id",{ascending:false}]]);
    expect(q.limit).toHaveBeenCalledWith(1);
    const second=mockQuery([{...row,id:b}]);
    const next=await callList({product_id:pid,limit:1,before:page.next_before!});
    expect(productAuditPageSchema.parse(next.structuredContent.events)).toMatchObject({count:1,has_more:false,next_before:null,events:[{id:b}]});
    expect(second.q.or).toHaveBeenCalledWith("created_at.lt."+time+",and(created_at.eq."+time+",id.lt."+a+")");
  });
  it("exports only safe details and receipt IDs, caps old large requests, preserves date filters",async()=>{
    const {q}=mockQuery([row]);
    const result=await callCsv({product_id:pid,limit:5000,from:"2026-11-24T22:00:00.123456+08:00",to:time});
    const exported=productAuditExportSchema.parse(result.structuredContent.export);
    expect(exported).toMatchObject({effective_limit:500,rows:1,has_more:false});
    expect(exported.csv).toContain("timestamp,action,product_id,actor,details,receipt_id");
    expect(exported.csv).toContain(a);
    expect(exported.csv).toContain('""price_cents"":1234');
    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
    expect(q.limit).toHaveBeenCalledWith(500);
    expect(q.gte).toHaveBeenCalledWith("created_at","2026-11-24T22:00:00.123456+08:00");
    expect(q.lte).toHaveBeenCalledWith("created_at",time);
  });
  it("continues after a server row cap and rejects missing count evidence",async()=>{
    // The DB returned fewer than requested but counted additional matching rows.
    const c="33333333-3333-4333-8333-333333333331";
    const first=mockQuery([row],null,3);
    const page=productAuditPageSchema.parse((await callList({product_id:pid,limit:500})).structuredContent.events);
    expect(page).toMatchObject({count:1,has_more:true,effective_limit:500});
    expect(first.q.limit).toHaveBeenCalledWith(500);
    mockQuery([{...row,id:b}],null,2);
    const next=productAuditPageSchema.parse((await callList({product_id:pid,limit:500,before:page.next_before!})).structuredContent.events);
    expect(next).toMatchObject({count:1,has_more:true,events:[{id:b}]});
    const third=mockQuery([{...row,id:c}],null,1);
    const last=productAuditPageSchema.parse((await callList({product_id:pid,limit:500,before:next.next_before!})).structuredContent.events);
    expect(last).toMatchObject({count:1,has_more:false,next_before:null,events:[{id:c}]});
    expect(third.q.or).toHaveBeenCalledWith("created_at.lt."+time+",and(created_at.eq."+time+",id.lt."+b+")");
    expect([...page.events,...next.events,...last.events].map(r=>r.id)).toEqual([a,b,c]);
    mockQuery([row],null,null as any);
    expect((await callList({product_id:pid,limit:1})).isError).toBe(true);
    mockQuery([],null,1);
    expect((await callList({product_id:pid,limit:1})).isError).toBe(true);
  });
  it("uses the actual Supabase HTTP query builder and continues to receipt 501",async()=>{
    const ids=Array.from({length:501},(_,i)=>"33333333-3333-4333-8333-"+(501-i).toString(16).padStart(12,"0"));
    const all=ids.map(id=>({...row,id}));
    const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
      const headers=new Headers(init?.headers);
      expect(headers.get("prefer")).toContain("count=exact");
      expect(url.searchParams.get("entity_id")).toBe("eq."+pid);
      expect(url.searchParams.get("select")).toBe("id,created_at,actor,action,entity,entity_id,draft_id:after->draft_id,new_draft_id:after->new_draft_id,restored_from:after->restored_from,status:after->status,is_active:after->is_active,catalog_visible:after->catalog_visible,price_cents:after->price_cents,currency:after->currency,row_count:after->row_count");
      expect(url.searchParams.get("entity")).toBe("in.(product,products)");
      expect(url.searchParams.get("action")).toBe("in.(draft_restored,product_published,store.product_publish,store.product_content_publish,draft_edit_fields,save_product_draft,draft.product_imported_from_url,draft.product_media_attached,mcp.store_update_live_product)");
      expect(url.searchParams.getAll("created_at")).toEqual(["gte.2026-11-24T22:00:00.123456+08:00","lte."+time]);
      expect(url.searchParams.get("select")).toContain("price_cents:after->price_cents");
      expect(url.searchParams.get("order")).toBe("created_at.desc,id.desc");
      expect(url.searchParams.get("limit")).toBe("500");
      const continuation=url.searchParams.get("or");
      if(continuation){
        expect(continuation).toBe("(created_at.lt."+time+",and(created_at.eq."+time+",id.lt."+ids[499]+"))");
        return new Response(JSON.stringify(all.slice(500)),{status:200,headers:{"content-type":"application/json","content-range":"0-0/1"}});
      }
      return new Response(JSON.stringify(all.slice(0,500)),{status:206,headers:{"content-type":"application/json","content-range":"0-499/501"}});
    });
    const client=createClient("https://audit-fixture.invalid","fixture-key",{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:fetcher as typeof fetch},realtime:{transport:class { constructor(){throw new Error("Unexpected realtime connection in audit fixture");} } as any}});
    const first=await readProductAuditPage(client,{product_id:pid,limit:500,from:"2026-11-24T22:00:00.123456+08:00",to:time});
    expect(first).toMatchObject({count:500,has_more:true});
    const second=await readProductAuditPage(client,{product_id:pid,limit:500,before:first.next_before!,from:"2026-11-24T22:00:00.123456+08:00",to:time});
    expect(second).toMatchObject({count:1,has_more:false,events:[{id:ids[500]}]});
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("rejects invalid cursor or reversed microsecond date range without reading",async()=>{
    expect((await callList({product_id:pid,limit:1,before:"untrusted-cursor"})).isError).toBe(true);
    expect((await callCsv({product_id:pid,limit:1,from:"2026-11-24T14:00:00.123457Z",to:time})).isError).toBe(true);
    expect((await callCsv({product_id:pid,limit:1,from:"2026-02-30T14:00:00Z"})).isError).toBe(true);
    expect(auth.supabaseServiceRole).not.toHaveBeenCalled();
  });
  it.each([
    [{...row,entity_id:b}],
    [{...row,action:"unrelated_private_action"}],
    [{...row,created_at:"2026-02-30T00:00:00Z"}],
    [row,{...row,id:a}],
    [{...row,id:b},row],
    [row,{...row,id:b,entity_id:b}],
    null,
  ].map(data=>({data})))("fails closed for malformed or out of scope data: $data",async({data})=>{
    mockQuery(data);
    const result=await callList({product_id:pid,limit:2});
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("read_failed");
    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  });
  it("rejects out of range and repeated cursor rows, and keeps DB errors private",async()=>{
    const db=mockQuery([row]).db;
    await expect(readProductAuditPage(db,{product_id:pid,limit:1,before:encodeAuditPageCursor(row)})).rejects.toThrow();
    await expect(readProductAuditPage(db,{product_id:pid,limit:1,from:"2026-11-24T14:00:00.123457Z"})).rejects.toThrow();
    mockQuery(null,{message:"PRIVATE_DB_ERROR"});
    expect(JSON.stringify(await callCsv({product_id:pid,limit:1}))).not.toContain("PRIVATE_DB_ERROR");
  });
  it("represents empty results and null actor/details without inventing receipts",async()=>{
    mockQuery([]);
    const r=await callList({product_id:pid,limit:1});
    expect(productAuditPageSchema.parse(r.structuredContent.events)).toMatchObject({count:0,events:[],has_more:false,next_before:null});
    mockQuery([{id:a,created_at:time,actor:null,action:row.action,entity:row.entity,entity_id:pid}]);
    const r2=await callCsv({product_id:pid,limit:1});
    expect(productAuditExportSchema.parse(r2.structuredContent.export).csv).toContain(",,,"+a);
  });
});
