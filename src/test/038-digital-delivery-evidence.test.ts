import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { libraryTicketOrigin } from "@/lib/store/library-ticket-origin.server";
const f = vi.hoisted(()=>({url:"https://staging.fixture.test/_server/fixture",rate:true, rpc:vi.fn(),from:vi.fn()}));
vi.mock("@tanstack/react-start/server",()=>({getRequest:()=>({url:f.url})}));
vi.mock("@tanstack/react-start",()=>({createServerFn:()=>{const b={middleware:()=>b,inputValidator:()=>b,handler:(fn:unknown)=>fn};return b;}}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc:f.rpc,from:f.from}}));
vi.mock("@/lib/rate-limit.server",()=>({checkRateLimit:()=>({ok:f.rate})}));
import { listGuestOrderDownloads, getLibraryDownloadUrl } from "@/lib/store/library.functions";
const orderId="11111111-2222-4333-8444-555555555555",token="11111111-2222-4333-8444-555555555556",entId="11111111-2222-4333-8444-555555555557";
const order={id:orderId,guest_token:token,user_id:null,guest_expires_at:null};
const entitlement={id:entId,product_id:"fixture-product",downloads_used:2,status:"active",user_id:null};
const product={id:"fixture-product",title:"Fixture PDF",download_limit:5};
const reply=(data:unknown,error:unknown=null)=>({data,error});
let results:Record<string,ReturnType<typeof reply>>;
const guest=()=> (listGuestOrderDownloads as unknown as (x:unknown)=>Promise<unknown>)({data:{orderId,token}});
const ticket=()=> (getLibraryDownloadUrl as unknown as (x:unknown)=>Promise<unknown>)({data:{entitlementId:entId},context:{userId:"fixture-actor"}});
beforeEach(()=>{
  vi.stubEnv("PUBLIC_APP_ORIGIN","https://staging.fixture.test");
  f.url="https://staging.fixture.test/_server/fixture";f.rate=true;f.rpc.mockReset().mockResolvedValue(reply({allowed:true,expires_in:60}));
  results={orders:reply(order),product_entitlements:reply([entitlement]),products:reply([product])};
  f.from.mockReset().mockImplementation((name:string)=>{const b={select:()=>b,eq:()=>b,in:()=>b,maybeSingle:async()=>results[name],then:(resolve:(v:unknown)=>unknown)=>Promise.resolve(results[name]).then(resolve)};return b;});
});
afterEach(()=>vi.unstubAllEnvs());
describe("Spec038 digital ticket origin and guest read evidence",()=>{
  it("issues a ticket on the configured staging origin only",async()=>{
    const result=await ticket();
    expect(result).toMatchObject({ok:true,url:expect.stringMatching(/^https:\/\/staging\.fixture\.test\/api\/store\/ticket\/[a-f0-9-]{36}$/),expiresIn:60});
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it.each([undefined,"https://ilwirsports.app","http://staging.fixture.test","https://staging.fixture.test/path","https://user:pass@staging.fixture.test","https://staging.fixture.test/?a=1"])("does not consume an allowance if origin config is %s",async origin=>{
    vi.stubEnv("PUBLIC_APP_ORIGIN",origin);expect(await ticket()).toEqual({ok:false,reason:"delivery_unavailable"});expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([undefined,""])("R121 issues a canonical same-origin ticket without optional deployment config (%s)",async origin=>{
    vi.stubEnv("PUBLIC_APP_ORIGIN",origin);
    f.url="https://ilwirsports.app/_server/fixture";
    expect(await ticket()).toMatchObject({ok:true,url:expect.stringMatching(/^https:\/\/ilwirsports\.app\/api\/store\/ticket\/[a-f0-9-]{36}$/),expiresIn:60,viewerId:"fixture-actor"});
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it.each(["https://ilwirsports.app.evil.test/","https://evil.test/?next=https://ilwirsports.app","http://ilwirsports.app/","https://ilwirsports.app:444/","https://user:pass@ilwirsports.app/"])("R121 refuses untrusted fallback request %s",async url=>{
    vi.stubEnv("PUBLIC_APP_ORIGIN",undefined);f.url=url;
    expect(await ticket()).toEqual({ok:false,reason:"delivery_unavailable"});expect(f.rpc).not.toHaveBeenCalled();
  });
  it("recovers the original persisted ticket after a malformed success without another issue",async()=>{
    f.rpc.mockImplementationOnce(async (_name:string,args:any)=>{
      const now=Date.now();
      results.store_download_tickets=reply({id:args.p_ticket,entitlement_id:entId,quota_deferred:true,issued_user_id:"fixture-actor",created_at:new Date(now).toISOString(),expires_at:new Date(now+60000).toISOString(),redeemed_at:null});
      results.product_entitlements=reply({...entitlement,user_id:"fixture-actor"});
      return reply({allowed:true,expires_in:999});
    });
    const result=await ticket();expect(result).toMatchObject({ok:true,viewerId:"fixture-actor",expiresIn:expect.any(Number)});
    expect(f.rpc).toHaveBeenCalledTimes(1);expect(f.from).toHaveBeenCalledWith("store_download_tickets");
  });
  it.each(["expired","older","other-owner","redeemed"] as const)("refuses %s recovery without reissuing",async reason=>{
    f.rpc.mockImplementationOnce(async (_name:string,args:any)=>{
      const now=Date.now(),created=now-(reason==="expired"?61000:reason==="older"?10000:0);
      results.store_download_tickets=reply({id:args.p_ticket,entitlement_id:entId,quota_deferred:true,issued_user_id:"fixture-actor",created_at:new Date(created).toISOString(),expires_at:new Date(created+60000).toISOString(),redeemed_at:reason==="redeemed"?new Date(now).toISOString():null});
      results.product_entitlements=reply({...entitlement,user_id:reason==="other-owner"?"other":"fixture-actor"});
      return reply({allowed:true,expires_in:999});
    });
    expect(await ticket()).toEqual({ok:false,reason:"delivery_unavailable"});expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses malformed issuance without exact private readback",async()=>{
    f.rpc.mockResolvedValueOnce(reply({allowed:true,expires_in:999}));
    results.store_download_tickets=reply(null);
    expect(await ticket()).toEqual({ok:false,reason:"delivery_unavailable"});expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it("rejects a forged or mismatched request origin even with valid configuration",async()=>{
    f.url="https://other.fixture.test/_server/fixture";expect(await ticket()).toEqual({ok:false,reason:"delivery_unavailable"});expect(f.rpc).not.toHaveBeenCalled();
    expect(libraryTicketOrigin("https://staging.fixture.test/", "https://staging.fixture.test/path")).toBe("https://staging.fixture.test");
  });
  it("returns the real allowance and a genuine zero only from verified rows",async()=>{
    expect(await guest()).toEqual({status:"available",items:[{entitlementId:entId,title:"Fixture PDF",downloadsLeft:3}]});
    results.product_entitlements=reply([{...entitlement,downloads_used:5}]);expect(await guest()).toMatchObject({status:"available",items:[{downloadsLeft:0}]});
  });
  it.each(["orders","product_entitlements","products"])("reports %s errors as unavailable, not empty",async table=>{
    results[table]=reply(null,{message:"fixture private internal error"});expect(await guest()).toEqual({status:"unavailable",items:[],reason:"read_failed"});
  });
  it("does not turn rate refusal, missing rows or malformed expiry into a successful empty list",async()=>{
    f.rate=false;expect(await guest()).toEqual({status:"unavailable",items:[],reason:"rate_limited"});expect(f.from).not.toHaveBeenCalled();f.rate=true;
    results.orders=reply(null);expect(await guest()).toEqual({status:"unavailable",items:[],reason:"not_verified"});
    results.orders=reply({...order,guest_expires_at:"bad"});expect(await guest()).toMatchObject({status:"unavailable"});
  });
  it("distinguishes authorized empty, expired, linked, and mismatched token without leaking items",async()=>{
    results.product_entitlements=reply([]);expect(await guest()).toEqual({status:"empty",items:[]});
    results.orders=reply({...order,guest_expires_at:"2000-01-01T00:00:00Z"});expect(await guest()).toEqual({status:"expired",items:[]});
    results.orders=reply({...order,user_id:"linked-actor"});expect(await guest()).toEqual({status:"linked",items:[]});
    results.orders=reply({...order,guest_token:"not-the-token"});expect(await guest()).toMatchObject({status:"unavailable",reason:"not_verified",items:[]});
  });
  it("refuses linked entitlement races and missing product evidence instead of inventing a zero",async()=>{
    results.product_entitlements=reply([{...entitlement,user_id:"linked-actor"}]);expect(await guest()).toEqual({status:"linked",items:[]});
    results.product_entitlements=reply([entitlement]);results.products=reply([]);expect(await guest()).toMatchObject({status:"unavailable"});
    results.products=reply([{...product,download_limit:null}]);expect(await guest()).toMatchObject({status:"unavailable"});
    results.products=reply([product]);results.product_entitlements=reply([{...entitlement,downloads_used:null}]);expect(await guest()).toMatchObject({status:"unavailable"});
  });
});
