/**
 * OG endpoint fallback behaviour.
 *
 * When the upstream DB lookup throws (timeout, outage, malformed data),
 * the share card must still render at HTTP 200 with image/svg+xml so
 * crawlers don't pin a broken-preview cache for hours. The endpoint
 * also tags the fallback with `x-ilwir-og-fallback: 1` so monitoring
 * can alert on elevated fallback rates.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type OgRoute = {
  options: {
    server: {
      handlers: {
        GET: (context: { params: Record<string, string> }) => Promise<Response>;
      };
    };
  };
};

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => {
              throw new Error("simulated DB outage");
            },
            // Session cards also exclude cancelled sessions before the read.
            neq: () => ({
              maybeSingle: async () => {
                throw new Error("simulated DB outage");
              },
            }),
          }),
          maybeSingle: async () => {
            throw new Error("simulated DB outage");
          },
        }),
      }),
    }),
  },
}));

// invite-tokens.server reads the HMAC secret from app_secrets; mock so
// the og/invite route can verify signatures without a live DB.
vi.mock("@/lib/invite-tokens.server", () => ({
  verifyInviteSignature: async () => false,
  hashInviteCode: (c: string) => `hash:${c}`,
  signInviteCode: async () => "AAAAAA",
}));

describe("OG endpoints fall back gracefully", () => {
  let UserRoute: OgRoute;
  let JoinRoute: OgRoute;
  let SessionSlugRoute: OgRoute;
  let InviteRoute: OgRoute;

  beforeEach(async () => {
    UserRoute = (await import("@/routes/api.public.og.user.$handle")).Route as unknown as OgRoute;
    JoinRoute = (await import("@/routes/api.public.og.join.$slug")).Route as unknown as OgRoute;
    SessionSlugRoute = (await import("@/routes/api.public.og.session-slug.$slug"))
      .Route as unknown as OgRoute;
    InviteRoute = (await import("@/routes/api.public.og.invite.$code")).Route as unknown as OgRoute;
  });

  async function call(route: OgRoute, params: Record<string, string>): Promise<Response> {
    return route.options.server.handlers.GET({ params });
  }

  it("user OG falls back to the branded card on DB outage", async () => {
    const res = await call(UserRoute, { handle: "yusuf" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("x-ilwir-og-fallback")).toBe("1");
    expect(await res.text()).toContain("No Ego. Just ILWIR.");
  });

  it("join OG falls back to the branded card on DB outage", async () => {
    const res = await call(JoinRoute, { slug: "friday-futsal-kl" });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-ilwir-og-fallback")).toBe("1");
  });

  it("session-slug OG falls back to the branded card on DB outage", async () => {
    const res = await call(SessionSlugRoute, { slug: "barakah-cup" });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-ilwir-og-fallback")).toBe("1");
  });

  it("invite OG returns the neutral fallback for malformed tokens", async () => {
    const res = await call(InviteRoute, { code: "not-a-real-token" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("x-ilwir-og-fallback")).toBe("1");
  });

  it("invite OG still renders (non-fallback path) for syntactically valid tokens", async () => {
    const res = await call(InviteRoute, { code: "A7K9QX-V8M3K2" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    const body = await res.text();
    // Signature verify returned false in the mock, so it shows the
    // neutral branded copy without disclosing details.
    expect(body).toContain("Invite link");
  });
});
