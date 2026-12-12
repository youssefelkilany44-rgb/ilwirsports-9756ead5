// @vitest-environment node
import {describe,expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";

const mock=vi.hoisted(()=>({
  eligible:new Set<string>(["futsal-kuala-lumpur","badminton-petaling-jaya","football-kuala-lumpur","badminton-kuala-lumpur"]),
  throws:false,
}));
vi.mock("@tanstack/react-router",()=>({createFileRoute:()=>((config:unknown)=>config)}));
vi.mock("@/lib/seo-public.functions",async(importOriginal)=>({
  // Editorial city pages list hreflang alternates, which need the real slug parser.
  ...(await importOriginal<typeof import("@/lib/seo-public.functions")>()),
  getCitySeoData:async({data}:{data:{sportSlug:string;citySlug:string}})=>{
    if(mock.throws)throw new Error("source unavailable");
    const key=data.sportSlug+"-"+data.citySlug;
    return mock.eligible.has(key)
      ? {summary:{count:1,priceRanges:[]},sessions:[{slug:"truthful-event"}],clubs:[],tournaments:[],profiles:[]}
      : {summary:{count:0,priceRanges:[]},sessions:[],clubs:[],tournaments:[],profiles:[]};
  },
}));
import {STATIC_PAGE_ENTRIES} from "@/lib/sitemap-shared";
import {CONDITIONAL_LEGACY_CITY_PAGES,resolveLegacyCitySitemapEntries} from "@/lib/sitemap-legacy-city-policy";
import {Route} from "@/routes/sitemap-pages[.]xml";
const GET=(Route as unknown as {server:{handlers:{GET:()=>Promise<Response>}}}).server.handlers.GET;
const source=readFileSync("src/routes/sitemap-pages[.]xml.ts","utf8");

describe("Spec036 R222 live city robots/sitemap parity",()=>{
 it("covers all currently data-gated legacy flat city head routes, not just 3 known misses",()=>{
   const keys=CONDITIONAL_LEGACY_CITY_PAGES.map(item=>item.path);
   expect(keys).toHaveLength(7);
   expect(new Set(keys).size).toBe(keys.length);
   for(const key of keys)expect(STATIC_PAGE_ENTRIES.some(x=>x.path===key)).toBe(true);
   expect(keys).toEqual(expect.arrayContaining(["/football-johor","/football-selangor","/padel-subang"]));
 });
 it("removes empty noindex city pages while preserving normal static content",async()=>{
   mock.throws=false;
   const rows=await resolveLegacyCitySitemapEntries(STATIC_PAGE_ENTRIES,async data=>({
     summary:{count:mock.eligible.has(data.sportSlug+"-"+data.citySlug)?1:0,priceRanges:[]},
     sessions:[],clubs:[],tournaments:[],profiles:[],
   }));
   const paths=rows.map(x=>x.path);
   expect(paths).toContain("/football-kuala-lumpur");
   expect(paths).toContain("/futsal-kuala-lumpur");
   expect(paths).not.toContain("/football-johor");
   expect(paths).not.toContain("/football-selangor");
   expect(paths).not.toContain("/padel-subang");
   expect(paths).toContain("/");
   expect(paths).toContain("/store"); // keep known public page
 });
 it("new real city content automatically promotes a page to the sitemap without changing a static list",async()=>{
   const before=await resolveLegacyCitySitemapEntries(STATIC_PAGE_ENTRIES,async()=>({summary:{count:0,priceRanges:[]}}));
   expect(before.some(x=>x.path==="/football-johor")).toBe(false);
   const after=await resolveLegacyCitySitemapEntries(STATIC_PAGE_ENTRIES,async input=>({
     summary:{count:input.citySlug==="johor"?1:0,priceRanges:[]},
   }));
   expect(after.some(x=>x.path==="/football-johor")).toBe(true);
 });
 it("keeps public page sitemap truthful during a DB/source failure",async()=>{
   mock.throws=true;
   const res=await GET();
   expect(res.status).toBe(503);
   expect(res.headers.get("cache-control")).toBe("no-store");
   mock.throws=false;
 });
 it("writes XML that matches the content-driven SSR noindex condition",async()=>{
   mock.throws=false;
   const res=await GET();
   expect(res.status).toBe(200);
   const xml=await res.text();
   expect(xml).toContain("https://ilwirsports.app/futsal-kuala-lumpur");
   expect(xml).toContain("https://ilwirsports.app/badminton-petaling-jaya");
   for(const excluded of ["football-johor","football-selangor","padel-subang"]){
     expect(xml).not.toContain("https://ilwirsports.app/"+excluded);
   }
   expect(xml).toContain("https://ilwirsports.app/store");
 });
 it("never flips a city page noindex or calls Google indexing API",()=>{
   expect(source).toContain("resolveLegacyCitySitemapEntries");
   expect(source).toContain("renderSitemapUnavailable");
   expect(source).not.toContain("indexable: true");
   expect(source).not.toContain("googleapis.com");
   const head=readFileSync("src/lib/city-seo-content.ts","utf8");
   expect(head).toContain("hasCitySeoContent");
   expect(head).toContain("noindex, follow");
 });
});
