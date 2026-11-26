import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractProductImportPreview, fetchWithTimeout } from "@/lib/product-import.functions";
import { fetchBoundedImport } from "@/lib/import-fetch-safety";

// Avoid unrelated application runtime initialization. Real importer helpers and orchestration run.
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return chain;
} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const safety = vi.hoisted(() => ({ check: vi.fn(async (_url: string) => {}) }));
vi.mock("@/lib/ssrf-guard.server", () => ({
  assertSafeUrl: safety.check,
  SsrfBlockedError: class SsrfBlockedError extends Error {},
}));

beforeEach(() => {
  safety.check.mockReset();
  safety.check.mockResolvedValue(undefined);
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("APIFY_API_KEY", "");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Spec038 domain 15 bounded marketplace/Shopify product imports", () => {
  const max = 8 * 1024 * 1024;
  it("rejects an oversized advertised body before consumption", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("small", { headers: { "content-length": String(max + 1) } })));
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 500)).rejects.toThrow(/maximum size/);
  });
  it("enforces the decoded streaming byte cap even without content-length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(max));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream)));
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 1000)).rejects.toThrow(/maximum size/);
  });
  it("rejects stalled bodies after the whole-response deadline and cancels the reader", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream)));
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 25)).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("keeps the deadline active while waiting on a delayed URL check", async () => {
    safety.check.mockImplementationOnce(async () => { await new Promise<void>(resolve => setTimeout(resolve, 70)); });
    const fetchMock = vi.fn(async () => new Response("public"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 15)).rejects.toMatchObject({name:"AbortError"});
    await new Promise(resolve => setTimeout(resolve, 75));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("never delegates an unsafe source URL to a public reader or external crawler", async () => {
    const source = "https://unsafe.example/products/kit";
    safety.check.mockImplementation(async url => {
      if (url === source) throw Object.assign(new Error("refused source"), { name: "SsrfBlockedError" });
    });
    const fetchMock = vi.fn(async () => new Response("no"));
    vi.stubGlobal("fetch", fetchMock);
    const preview = await extractProductImportPreview(source);
    expect(preview.degraded).toBe(true);
    expect(preview.title).toBeNull();
    expect(preview.attempts.some(a => a.status === "failed")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("routes a Shopify product through the real shared preview orchestrator without retail or stock invention", async () => {
    const source = "https://fixture.myshopify.com/en-my/products/kit";
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({
      id: 42, handle: "kit", title: "Fixture kit",
      description: "Source facts for an exercise kit.", available: true,
      options: [{ name: "Size", position: 1 }],
      variants: [{ id: 43, option1: "M", sku: "KIT-M", price: 4200 }],
      images: [],
    }), { headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await extractProductImportPreview(source);
    expect(result).toMatchObject({ title: "Fixture kit", degraded: true, price_cents: null, currency: null,
      canonical: { extractor: "shopify_ajax", source_product_id: "42",
        variants: [{ source_variant_id: "43", size: "M", sku: "KIT-M", price_cents: null, stock: null }] } });
    expect(result.attempts).toContainEqual(expect.objectContaining({ stage: "shopify_ajax", status: "success" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://fixture.myshopify.com/en-my/products/kit.js");
  });

  it("preserves legitimate response status, headers and decoded payload", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"title":"Kit"}', {status: 200, headers: {"content-type":"application/json"}})));
    const res = await fetchWithTimeout("https://store.example/products/kit", undefined, 500);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({title:"Kit"});
  });
  it("honors a caller abort and does not start a new fetch", async () => {
    const abort = new AbortController();abort.abort();
    const fetchMock = vi.fn();vi.stubGlobal("fetch",fetchMock);
    await expect(fetchWithTimeout("https://store.example/products/kit",{signal:abort.signal},500)).rejects.toMatchObject({name:"AbortError"});
    expect(fetchMock).not.toHaveBeenCalled();expect(safety.check).not.toHaveBeenCalled();
  });
  it("waits for redirect body cleanup before starting the next hop", async () => {
    let release!: () => void;
    const cancellation = new Promise<void>(resolve => { release = resolve; });
    const cancel = vi.fn(() => cancellation);
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(stream, { status: 302, headers: { location: "/new" } }))
      .mockResolvedValueOnce(new Response("finished"));
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchWithTimeout("https://store.example/products/kit", undefined, 500);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    expect(await (await pending).text()).toBe("finished");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("fails closed when a redirect body cannot be released within the deadline", async () => {
    let release!:()=>void;
    const cancel = vi.fn(() => new Promise<void>(resolve => { release=resolve; }));
    const fetchMock = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ cancel }),
      { status: 302, headers: { location: "/new" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 25))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release();
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  it("limits concurrent downloads and releases capacity on failure and completion", async () => {
    const controls = new Map<string,{resolve:(response:Response)=>void; reject:(error:Error)=>void}>();
    const fetchMock = vi.fn((url: string) => new Promise<Response>((resolve,reject) => {
      controls.set(url,{resolve,reject});
    })) as unknown as typeof fetch;
    const url = (id:string) => "https://store.example/products/" + id;
    const check = async () => {};
    const load = (id:string) => fetchBoundedImport(url(id),undefined,5000,check,fetchMock);
    const a = load("a");
    const b = load("b");
    const rejectedB = expect(b).rejects.toThrow(/fixture transport failure/);
    await vi.waitFor(() => expect(controls.size).toBe(2));
    await expect(load("c")).rejects.toThrow(/capacity is busy/);
    controls.get(url("a"))!.resolve(new Response("a"));
    controls.get(url("b"))!.reject(new Error("fixture transport failure"));
    expect(await (await a).text()).toBe("a");
    await rejectedB;
    const c = load("c");
    await vi.waitFor(() => expect(controls.size).toBe(3));
    controls.get(url("c"))!.resolve(new Response("c"));
    expect(await (await c).text()).toBe("c");
  });
  it("cancels a late response from a transport that ignored the abort signal", async () => {
    let finish!: (response: Response) => void;
    const cancel = vi.fn();
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const result = fetchWithTimeout("https://store.example/products/late", undefined, 25);
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    finish(new Response(new ReadableStream<Uint8Array>({ cancel })));
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  it("does not forward a standalone connection key to another origin", async () => {
    const fetchMock = vi.fn(async () => new Response(null, {status:302,headers:{location:"https://other.example/redirect"}}));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithTimeout("https://gateway.example/actor",{headers:{"X-Connection-Api-Key":"fixture-only"}}, 300)).rejects.toThrow(/Authenticated cross-origin redirect blocked/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  const shopifySource = "https://fixture.myshopify.com/en-my/products/kit";
  const ajaxPayload = {id:42,handle:"kit",title:"Fixture kit",variants:[],options:[],images:[]};
  it("rejects cross-origin Shopify redirects before following or trying recovery adapters", async()=>{
    const transport=vi.fn(async()=>new Response(null,{status:302,headers:{location:"https://other.example/products/kit.js"}}));vi.stubGlobal("fetch",transport);
    const result=await extractProductImportPreview(shopifySource);
    expect(result.title).toBeNull();expect(result.recovery).toEqual(["upload_images","enter_manually"]);expect(transport).toHaveBeenCalledTimes(1);
  });
  it("retains final same-origin Ajax provenance after locale redirect", async()=>{
    const transport=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"/products/kit.js"}})).mockResolvedValueOnce(new Response(JSON.stringify(ajaxPayload)));vi.stubGlobal("fetch",transport);
    const result=await extractProductImportPreview(shopifySource);expect(result.canonical.raw_source_reference).toBe("https://fixture.myshopify.com/products/kit.js");expect(transport).toHaveBeenCalledTimes(2);
  });
  it("rejects same-origin redirection to a different product even if payload handle matches", async()=>{
    const transport=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"/products/other.js"}})).mockResolvedValueOnce(new Response(JSON.stringify(ajaxPayload)));vi.stubGlobal("fetch",transport);
    const result=await extractProductImportPreview(shopifySource);expect(result.title).toBeNull();expect(result.recovery).toEqual(["upload_images","enter_manually"]);expect(transport).toHaveBeenCalledTimes(2);
  });
  it("treats redirected 404 to another product as a terminal identity failure", async()=>{
    const transport=vi.fn().mockResolvedValueOnce(new Response(null,{status:302,headers:{location:"/products/other.js"}})).mockResolvedValueOnce(new Response(null,{status:404}));vi.stubGlobal("fetch",transport);
    const result=await extractProductImportPreview(shopifySource);expect(result.title).toBeNull();expect(result.recovery).toEqual(["upload_images","enter_manually"]);expect(transport).toHaveBeenCalledTimes(2);
  });
  it("recovers ordinary Ajax endpoint failure using the established HTML adapter", async()=>{
    const html="<html><head><title>Fallback kit</title><meta property=\"og:title\" content=\"Fallback kit\"><meta property=\"og:description\" content=\"A real fallback exercise kit description\"></head></html>";
    const transport=vi.fn().mockResolvedValueOnce(new Response(null,{status:404})).mockResolvedValueOnce(new Response(html));vi.stubGlobal("fetch",transport);
    const result=await extractProductImportPreview(shopifySource);expect(result.title).toContain("Fallback kit");expect(result.canonical.extractor).toBe("direct_html");expect(transport).toHaveBeenCalledTimes(2);
  });
  it("keeps slots occupied by abort-ignoring downloads until their late bodies are cancelled", async()=>{
    const controls:((r:Response)=>void)[]=[];const transport=vi.fn(()=>new Promise<Response>(resolve=>controls.push(resolve))) as unknown as typeof fetch;
    const load=()=>fetchBoundedImport("https://fixture.example/a",undefined,25,async()=>{},transport);
    const a=load();const b=load();await Promise.all([expect(a).rejects.toMatchObject({name:"AbortError"}),expect(b).rejects.toMatchObject({name:"AbortError"})]);
    await expect(load()).rejects.toThrow(/capacity is busy/);expect(controls).toHaveLength(2);controls.forEach(done=>done(new Response("late")));await new Promise(resolve=>setTimeout(resolve,0));
    const c=fetchBoundedImport("https://fixture.example/a",undefined,100,async()=>{},async()=>new Response("ok"));expect(await(await c).text()).toBe("ok");
  });
});
