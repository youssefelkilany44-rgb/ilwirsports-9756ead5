/**
 * URL inspection spends the site's Search Console account, so only an admin
 * may run it, and the role is decided on the server from the caller's token.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ roles: {} as Record<string, boolean>, fetch: vi.fn() }));

vi.mock("@tanstack/react-start", () => {
  const chain = (mws: any[], validate?: (d: unknown) => unknown): any => ({
    middleware: (more: any[]) => chain([...mws, ...more], validate),
    inputValidator: (v: (d: unknown) => unknown) => chain(mws, v),
    handler: (fn: (a: any) => unknown) => async (a: { data: unknown }) => {
      let context: Record<string, unknown> = {};
      for (const m of mws) context = { ...context, ...(await m.run()) };
      return fn({ data: validate ? validate(a.data) : a.data, context });
    },
  });
  return { createServerFn: () => chain([]) };
});

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {
    run: async () => ({
      userId: "user-1",
      supabase: {
        rpc: async (_n: string, a: { _role: string }) => ({ data: h.roles[a._role] === true }),
      },
    }),
  },
}));

beforeEach(() => {
  h.roles = {};
  h.fetch.mockReset();
  h.fetch.mockResolvedValue(
    new Response(JSON.stringify({ inspectionResult: {} }), { status: 200 }),
  );
  vi.stubGlobal("fetch", h.fetch);
  process.env.LOVABLE_API_KEY = "test-key";
  process.env.GOOGLE_SEARCH_CONSOLE_API_KEY = "test-gsc";
});

describe("inspectUrl", () => {
  it("refuses a signed-in user without the admin role and calls nothing", async () => {
    const { inspectUrl } = await import("@/lib/seo-url-inspection.functions");
    const out = await (inspectUrl as any)({ data: { url: "https://ilwirsports.app/" } });
    expect(out).toEqual({ ok: false, status: "error", error: "Admin access required." });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("lets an admin reach Search Console", async () => {
    h.roles = { admin: true };
    const { inspectUrl } = await import("@/lib/seo-url-inspection.functions");
    await (inspectUrl as any)({ data: { url: "https://ilwirsports.app/" } });
    expect(h.fetch).toHaveBeenCalledTimes(1);
  });
});
