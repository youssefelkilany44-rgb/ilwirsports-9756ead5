import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSafeUrl, SsrfBlockedError } from "@/lib/ssrf-guard.server";

afterEach(() => vi.unstubAllGlobals());
describe("Spec038 URL-import special-address and credential rejection", () => {
  it.each([
    "http://[::ffff:a9fe:a9fe]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[fec0::1]/",
    "http://[ff02::1]/",
    "http://[2002:7f00:1::1]/",
    "https://user:pass@example.test/",
  ])("refuses %s before network activity", async (url) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({Status:0,Answer:[{type:1,data:"93.184.216.34"}]})));
    vi.stubGlobal("fetch", fetchMock);
    await expect(assertSafeUrl(url)).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects a DNS response containing a private IPv4-mapped AAAA record even when A is public", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify({Status:0, Answer:
      url.includes("type=AAAA") ? [{type:28,data:"::ffff:127.0.0.1"}] : [{type:1,data:"93.184.216.34"}]
    }))));
    await expect(assertSafeUrl("https://example.test/products/kit")).rejects.toBeInstanceOf(SsrfBlockedError);
  });
  it("still permits ordinary public IPv4 and global IPv6 literals", async () => {
    await expect(assertSafeUrl("https://93.184.216.34/")).resolves.toBeUndefined();
    await expect(assertSafeUrl("https://[2606:2800:220:1::1]/")).resolves.toBeUndefined();
  });
});
