import { describe, expect, it, vi } from "vitest";

const upsert = vi.fn(async () => ({ error: null }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ upsert }) },
}));

describe("marketing unsubscribe GET is a confirm page, never a write", () => {
  it("GET returns a POST form and does not touch consent (mail scanners prefetch GET)", async () => {
    const { confirmPage } = await import("@/routes/api.public.marketing-unsubscribe");
    const res = await confirmPage({
      request: new Request("https://ilwirsports.app/api/public/marketing-unsubscribe?t=mu1.abc"),
    });
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).toContain('method="post"');
    expect(html).toContain("t=mu1.abc");
    expect(html).toContain("noindex");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("escapes a hostile token in the form action", async () => {
    const { confirmPage } = await import("@/routes/api.public.marketing-unsubscribe");
    const res = await confirmPage({
      request: new Request(
        'https://ilwirsports.app/api/public/marketing-unsubscribe?t="><script>x</script>',
      ),
    });
    const html = await res.text();
    expect(html).not.toContain("<script>x</script>");
  });
});
