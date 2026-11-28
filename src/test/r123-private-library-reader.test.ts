// @vitest-environment node
import { beforeEach,describe,expect,it,vi } from "vitest";
const h=vi.hoisted(()=>({from:vi.fn(),download:vi.fn(),rate:vi.fn(()=>({ok:true})),reads:0,owner:"user-a",revoked:false,changed:false}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from,storage:{from:()=>({download:h.download})}}}));
vi.mock("@/lib/rate-limit.server",()=>({checkRateLimit:h.rate}));
vi.mock("@/lib/store/digital-delivery.server",()=>({DIGITAL_BUCKET:"store-digital",DOWNLOAD_PROXY_MAX_BYTES:64*1024*1024}));
import { readPrivateLibraryPdf } from "@/lib/store/library-read.server";
import { fetchLibraryPdf,isReadablePdf,READER_MAX_BYTES } from "@/lib/store/library-reader";
const ENT="11111111-1111-4111-8111-111111111111";
const PDF="%PDF-1.7\n%fixture";
const baseAsset={id:"asset-1",storage_path:"private/a.pdf",version:1,mime:"application/pdf",bytes:PDF.length};
let asset:any;
let wrong=false;
beforeEach(()=>{
  h.reads=0;h.owner="user-a";h.revoked=false;h.changed=false;wrong=false;asset={...baseAsset};
  h.rate.mockReset().mockReturnValue({ok:true});
  h.download.mockReset().mockResolvedValue({data:new Blob([PDF]),error:null});
  h.from.mockReset().mockImplementation((table:string)=>{
    const filters:Record<string,unknown>={};
    const b={select:()=>b,eq:(k:string,v:unknown)=>{filters[k]=v;return b;},
      maybeSingle:async()=>{
        if(table==="product_entitlements"){
          h.reads++;
          const ent={id:ENT,user_id:h.owner,product_id:"product-1",status:h.revoked&&h.reads>1?"revoked":"active"};
          expect(filters).toMatchObject({id:ENT,user_id:expect.any(String),status:"active"});
          if(wrong||filters.user_id!==ent.user_id||ent.status!=="active")return {data:null,error:null};
          return {data:ent,error:null};
        }
        expect(table).toBe("product_digital_assets");
        expect(filters).toMatchObject({product_id:"product-1",is_current:true});
        return {data:h.changed&&h.reads>1?{...asset,version:2}:asset,error:null};
      }};
    return b;
  });
});
describe("R123 private PDF reading authority",()=>{
  it("returns private bounded PDF bytes without any download mutation",async()=>{
    const res=await readPrivateLibraryPdf(ENT,"user-a");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(res.headers.get("Content-Disposition")).toContain("attachment");
    expect(await res.text()).toBe(PDF);
    expect(h.reads).toBe(2);
    expect(h.download).toHaveBeenCalledWith(baseAsset.storage_path);
    // mock supports only SELECT and storage download: any mutation fails the test.
  });
  it("refuses anonymous and another account before storage",async()=>{
    expect((await readPrivateLibraryPdf(ENT,null)).status).toBe(401);
    expect((await readPrivateLibraryPdf(ENT,"other")).status).toBe(404);
    expect(h.download).not.toHaveBeenCalled();
  });
  it("fails closed after revocation or rotation while storage was fetched",async()=>{
    h.revoked=true;
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
    h.reads=0;h.revoked=false;h.changed=true;
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
  });
  it("does not read unsupported MIME or oversized metadata",async()=>{
    asset.mime="text/html";
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
    asset={...baseAsset,bytes:READER_MAX_BYTES+1};
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
    expect(h.download).not.toHaveBeenCalled();
  });
  it("rejects wrong byte signature, length, storage errors and rate refusal",async()=>{
    h.download.mockResolvedValueOnce({data:new Blob(["X".repeat(PDF.length)]),error:null});
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
    h.download.mockResolvedValueOnce({data:new Blob(["%PDF-"]),error:null});
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(404);
    h.download.mockRejectedValueOnce(new Error("private storage failure"));
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(503);
    h.rate.mockReturnValue({ok:false});
    expect((await readPrivateLibraryPdf(ENT,"user-a")).status).toBe(429);
  });
});
describe("R123 bounded actor-scoped reader fetch",()=>{
  const make=()=>({authConfirmed:true,actorRevision:1,user:{id:"user-a"},session:{user:{id:"user-a"},access_token:"fixture-token"}});
  const response=(value=PDF,len=PDF.length,type="application/pdf")=>new Response(value,{headers:{"Content-Type":type,"Content-Length":String(len)}});
  it("advertises only bounded actual PDF metadata",()=>{
    expect(isReadablePdf(baseAsset)).toBe(true);
    expect(isReadablePdf({...baseAsset,mime:"application/zip"})).toBe(false);
    expect(isReadablePdf({...baseAsset,bytes:READER_MAX_BYTES+1})).toBe(false);
  });
  it("fetches same origin with only current bearer and validates exact bytes",async()=>{
    const spy=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(response());
    try{
      const bytes=await fetchLibraryPdf({entitlementId:ENT,actor:"user-a",revision:1,signal:new AbortController().signal,current:make});
      expect(new TextDecoder().decode(bytes)).toBe(PDF);
      expect(spy).toHaveBeenCalledWith("/api/store/download/"+ENT+"?intent=read",expect.objectContaining({redirect:"error",cache:"no-store",credentials:"omit",headers:expect.anything()}));
      const req=spy.mock.calls[0][1];expect(new Headers(req?.headers).get("authorization")).toBe("Bearer fixture-token");
    }finally{spy.mockRestore();}
  });
  it("rejects stale actor before sending, and after transport switches identity",async()=>{
    const spy=vi.spyOn(globalThis,"fetch").mockImplementation(async()=>{state.actorRevision=2;return response();});
    const state=make();
    try{
      await expect(fetchLibraryPdf({entitlementId:ENT,actor:"user-a",revision:9,signal:new AbortController().signal,current:()=>state})).rejects.toThrow();
      expect(spy).not.toHaveBeenCalled();
      await expect(fetchLibraryPdf({entitlementId:ENT,actor:"user-a",revision:1,signal:new AbortController().signal,current:()=>state})).rejects.toThrow();
      expect(spy).toHaveBeenCalledTimes(1);
    }finally{spy.mockRestore();}
  });
  it("rejects incorrect MIME, short, excessive and forged actual body",async()=>{
    const spy=vi.spyOn(globalThis,"fetch");
    const opts={entitlementId:ENT,actor:"user-a",revision:1,signal:new AbortController().signal,current:make};
    try{
      for(const res of [response(PDF,PDF.length,"text/html"),response(PDF,PDF.length+1),response(PDF,5),response("X".repeat(PDF.length)),response(PDF,READER_MAX_BYTES+1)]){
        spy.mockResolvedValueOnce(res);
        await expect(fetchLibraryPdf(opts)).rejects.toThrow();
      }
    }finally{spy.mockRestore();}
  });
});
