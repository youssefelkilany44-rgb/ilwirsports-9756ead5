import { describe, expect, it, vi } from "vitest";
import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";

describe("server-function actual-emission actor fence", () => {
  it("refuses an A-to-B-to-A epoch change while middleware was awaiting a session", async () => {
    let epoch = 1;
    const transport = vi.fn<typeof fetch>();
    const send = createActorScopedFetch({
      assertCurrent: () => { if (epoch !== 1) throw new Error("actor changed"); },
      accessToken: () => "test-session-a",
      transport,
    });
    epoch = 2; epoch = 3;
    await expect(send("https://example.test/function", { headers: { Authorization: "Bearer test-session-a" } }))
      .rejects.toThrow("actor changed");
    expect(transport).not.toHaveBeenCalled();
  });
  it("refuses an unmounted caller before emission", async () => {
    let mounted = true;
    const transport = vi.fn<typeof fetch>();
    const send = createActorScopedFetch({
      assertCurrent: () => { if (!mounted) throw new Error("unmounted"); },
      accessToken: () => "test-session-a", transport,
    });
    mounted = false;
    await expect(send("https://example.test/function", { headers: { Authorization: "Bearer test-session-a" } }))
      .rejects.toThrow("unmounted");
    expect(transport).not.toHaveBeenCalled();
  });
  it("does not emit another actor's header even if a caller snapshot has not updated yet", async () => {
    const transport = vi.fn<typeof fetch>();
    const send = createActorScopedFetch({ assertCurrent: () => undefined, accessToken: () => "test-session-a", transport });
    await expect(send("https://example.test/function", { headers: { Authorization: "Bearer test-session-b" } }))
      .rejects.toThrow("actor_scope_changed");
    expect(transport).not.toHaveBeenCalled();
  });
  it("uses the refreshed same-actor token when middleware and confirmed state agree", async () => {
    const response = new Response("ok");
    const transport = vi.fn<typeof fetch>().mockResolvedValue(response);
    const send = createActorScopedFetch({ assertCurrent: () => undefined, accessToken: () => "test-refreshed-session", transport });
    const request = new Request("https://example.test/function", { headers: { Authorization: "Bearer test-refreshed-session" } });
    expect(await send(request)).toBe(response);
    expect(transport).toHaveBeenCalledWith(request, undefined);
  });
  it("cancels a stale response body before allowing it into the current UI", async () => {
    let current = true;
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }));
    const transport = vi.fn<typeof fetch>().mockImplementation(async () => { current = false; return response; });
    const send = createActorScopedFetch({
      assertCurrent: () => { if (!current) throw new Error("actor changed"); },
      accessToken: () => "test-session-a", transport,
    });
    await expect(send("https://example.test/function", { headers: { Authorization: "Bearer test-session-a" } }))
      .rejects.toThrow("actor changed");
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
