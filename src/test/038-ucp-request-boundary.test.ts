// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isUnexpired, readShopperBody, shopperCheckoutOrigin, SHOPPER_BODY_LIMIT } from "@/lib/ucp/request-boundary";

const stage="https://stage.example";
const request=(body:BodyInit,headers?:HeadersInit)=>new Request(stage+"/api/ucp/mcp",{method:"POST",body,headers});

describe("R50 shopper request boundaries",()=>{
  it("fails closed on absent, malformed, expired and exactly expired timestamps",()=>{
    const now=Date.parse("2026-11-26T12:00:00Z");
    for(const value of [undefined,null,"","invalid",42,"2026-11-26T11:59:59Z","2026-11-26T12:00:00Z"])
      expect(isUnexpired(value,now)).toBe(false);
    expect(isUnexpired("2026-11-26T12:00:01Z",now)).toBe(true);
  });
  it("requires the configured canonical HTTPS origin and the actual request to agree",()=>{
    expect(shopperCheckoutOrigin(stage,stage+"/api/ucp/mcp")).toBe(stage);
    expect(shopperCheckoutOrigin(stage+"/",stage+"/api/ucp/mcp")).toBe(stage);
    for(const configured of [undefined,"",stage+"/path",stage+"?query=true",stage+"#fragment","https://u:p@stage.example","http://stage.example",stage+" "])
      expect(shopperCheckoutOrigin(configured,stage+"/api/ucp/mcp")).toBeNull();
    expect(shopperCheckoutOrigin(stage,undefined)).toBeNull();
    expect(shopperCheckoutOrigin(stage,"https://ilwirsports.app/api/ucp/mcp")).toBeNull();
    expect(shopperCheckoutOrigin(stage,"http://stage.example/api/ucp/mcp")).toBeNull();
  });
  it("decodes a valid JSON body",async()=>{
    expect(await readShopperBody(request(JSON.stringify({jsonrpc:"2.0",method:"ping",id:1}))))
      .toEqual({jsonrpc:"2.0",method:"ping",id:1});
  });
  it("rejects oversized declared lengths and malformed JSON",async()=>{
    await expect(readShopperBody(request("{}",{"content-length":String(SHOPPER_BODY_LIMIT+1)}))).rejects.toMatchObject({status:413});
    await expect(readShopperBody(request("{"))).rejects.toMatchObject({status:400});
  });
  it("enforces the byte limit without relying on Content-Length or character count",async()=>{
    const body=JSON.stringify("界".repeat(SHOPPER_BODY_LIMIT/2));
    expect(body.length).toBeLessThan(SHOPPER_BODY_LIMIT);
    await expect(readShopperBody(request(body))).rejects.toMatchObject({status:413});
  });
  it("cancels a chunked oversized request",async()=>{
    let cancelled=false;
    const stream=new ReadableStream<Uint8Array>({
      start(controller){controller.enqueue(new Uint8Array(SHOPPER_BODY_LIMIT));controller.enqueue(new Uint8Array(1));},
      cancel(){cancelled=true;},
    });
    const incoming=new Request(stage+"/api/ucp/mcp",{method:"POST",body:stream,duplex:"half"} as RequestInit);
    await expect(readShopperBody(incoming)).rejects.toMatchObject({status:413});
    expect(cancelled).toBe(true);
  });
  it("times out and cancels a stalled body",async()=>{
    let cancelled=false;
    const stream=new ReadableStream<Uint8Array>({cancel(){cancelled=true;}});
    const incoming=new Request(stage+"/api/ucp/mcp",{method:"POST",body:stream,duplex:"half"} as RequestInit);
    await expect(readShopperBody(incoming,15)).rejects.toMatchObject({status:408});
    expect(cancelled).toBe(true);
  });
});
