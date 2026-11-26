import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractProductImportPreview, fetchWithTimeout } from "@/lib/product-import.functions";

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
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const fetchMock = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ cancel }),
      { status: 302, headers: { location: "/new" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithTimeout("https://store.example/products/kit", undefined, 25))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not forward a standalone connection key to another origin", async () => {
    const fetchMock = vi.fn(async () => new Response(null, {status:302,headers:{location:"https://other.example/redirect"}}));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithTimeout("https://gateway.example/actor",{headers:{"X-Connection-Api-Key":"fixture-only"}}, 300)).rejects.toThrow(/Authenticated cross-origin redirect blocked/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
