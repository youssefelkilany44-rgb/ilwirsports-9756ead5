// @vitest-environment node
import {describe,expect,it,vi} from "vitest";

const database = vi.hoisted(()=>({
  response: { data: [] as unknown[] | null,error: null as unknown,count: 0 as number|null },
  throwOnRead: false,
}));
vi.mock("@tanstack/react-router",()=>({ createFileRoute:()=>((config:unknown)=>config) }));
vi.mock("@/integrations/supabase/client.server",()=>({
  supabaseAdmin:{
    from:(name:string)=>{
      if(name!=="articles")throw new Error("wrong table");
      if(database.throwOnRead)throw new Error("upstream db unavailable");
      const q={
        select:(_columns:string,_opts:unknown)=>q,
        eq:(_field:string,_value:string)=>q,
        order:(_column:string,_opts:unknown)=>q,
        limit:async(_n:number)=>database.response,
      };
      return q;
    },
  },
}));
import { Route } from "@/routes/sitemap-articles[.]xml";

const GET=(Route as unknown as {server:{handlers:{GET:()=>Promise<Response>}}}).server.handlers.GET;
describe("Spec036 R221 actual article sitemap HTTP failure truth",()=>{
 it("returns 503 no-store on a failed source query, not an empty successful index",async()=>{
   database.throwOnRead=false;
   database.response={data:null,error:{code:"42501"},count:null};
   const r=await GET();
   expect(r.status).toBe(503);
   expect(r.headers.get("cache-control")).toBe("no-store");
   expect(r.headers.get("retry-after")).toBe("300");
   expect(await r.text()).not.toContain("<urlset");
 });
 it("returns 503 when DB silently truncates a supposedly complete article inventory",async()=>{
   database.response={data:[{slug:"one",metadata:{indexable:true},status:"published",updated_at:"2026-11-19"}],error:null,count:2};
   const r=await GET();
   expect(r.status).toBe(503);
 });
 it("returns 503 when source access throws before any rows exist",async()=>{
   database.throwOnRead=true;
   const r=await GET();
   expect(r.status).toBe(503);
   database.throwOnRead=false;
 });
 it("serves 200 XML only with valid eligible articles, never manual noindex or private stories",async()=>{
   database.response={data:[
     {slug:"public-guide",status:"published",metadata:{indexable:true},updated_at:"2026-11-20T00:17:00Z"},
     {slug:"manual-noindex",status:"published",metadata:{indexable:false},updated_at:"2026-11-19T00:00:00Z"},
     {slug:"private-story",status:"published",metadata:{session_article:true,indexable:false},updated_at:"2026-11-19T00:00:00Z"},
     {slug:"verified-story",status:"published",metadata:{session_article:true,indexable:true},updated_at:"2026-11-19T00:00:00Z"},
   ],error:null,count:4};
   const response=await GET();
   expect(response.status).toBe(200);
   const xml=await response.text();
   expect(xml).toContain("<urlset");
   expect(xml).toContain("https://ilwirsports.app/blog/public-guide");
   expect(xml).toContain("https://ilwirsports.app/blog/verified-story");
   expect(xml).not.toContain("manual-noindex");
   expect(xml).not.toContain("private-story");
 });
});
