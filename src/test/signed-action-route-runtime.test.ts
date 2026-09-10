import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

const UID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";

vi.mock("@/integrations/supabase/client.server", () => ({
  // The invalid-token POST path must not touch the database. The valid-token
  // POST path is intentionally allowed to reach the real consumer and fail
  // closed because this runtime test has no migration-backed DB.
  supabaseAdmin: {
    from: () => ({
      insert: async () => ({ data: null, error: { message: "signed-action DB unavailable" } }),
    }),
  },
}));

describe("signed-action public route runtime", () => {
  beforeEach(() => {
    process.env.SIGNED_ACTION_SECRET = "route-runtime-secret-0123456789abcdef-0123456789";
  });

  afterEach(() => {
    delete process.env.SIGNED_ACTION_SECRET;
  });

  it("GET verifies and renders without claiming the nonce", async () => {
    const { mintSignedActionUrl } = await import("@/lib/signed-action.server");
    const minted = await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" });
    const { Route } = await import("@/routes/api.public.signed-action");
    const handler = (Route.options as any).server.handlers.GET;
    const response = await handler({ request: new Request(minted!.url) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await response.text()).toContain('method="POST"');
  });

  it("POST emits an absolute same-origin Location and never treats DB failure as success", async () => {
    const { mintSignedActionUrl } = await import("@/lib/signed-action.server");
    const minted = await mintSignedActionUrl({ userId: UID, sessionId: SID, allowedAction: "rsvp_yes" });
    const { Route } = await import("@/routes/api.public.signed-action");
    const handler = (Route.options as any).server.handlers.POST;
    const response = await handler({
      request: new Request("https://ilwir.test/api/public/signed-action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: minted!.token }),
      }),
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toMatch(/^https:\/\/ilwir\.test\/sessions\//);
    expect(response.headers.get("location")).toContain("signed=error");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("POST invalid bearer input redirects without reflecting the token", async () => {
    const { Route } = await import("@/routes/api.public.signed-action");
    const handler = (Route.options as any).server.handlers.POST;
    const response = await handler({
      request: new Request("https://ilwir.test/api/public/signed-action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "not-a-token" }),
      }),
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://ilwir.test/?signed=error");
    expect(response.headers.get("location")).not.toContain("not-a-token");
  });
});
