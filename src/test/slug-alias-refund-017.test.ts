/**
 * Spec 017 FR-017-70 (editable session URLs + permanent aliases) and
 * Phase D v3 D-053 (refund fetch "Illegal invocation" on Workers).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("suggestSessionSlug — premium link with Malaysia time", () => {
  it("adds the MYT time range and drops times already in the title", async () => {
    const { suggestSessionSlug } = await import("@/lib/session-slug-suggest");
    // 21:00–23:00 MYT = 13:00–15:00 UTC
    const s = suggestSessionSlug(
      "Seri Riana Residence Futsal 9:00pm to 10:00pm",
      "2026-10-08T13:00:00Z",
      "2026-10-08T15:00:00Z",
    );
    expect(s).toBe("seri-riana-residence-futsal-9-00pm-to-11-00pm");
    expect(s.length).toBeLessThanOrEqual(48);
    expect(s).toMatch(/^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$/);
  });
  it("retains the full descriptive session title within the 180-char session limit", async () => {
    const { suggestSessionSlug } = await import("@/lib/session-slug-suggest");
    const s = suggestSessionSlug("A very very long session name for the whole brotherhood league night", "2026-10-08T13:00:00Z", "2026-10-08T15:30:00Z");
    expect(s.length).toBeLessThanOrEqual(180);
    expect(s).toContain("whole-brotherhood-league-night");
    expect(s.endsWith("9-00pm-to-11-30pm")).toBe(true);
  });
});

describe("slug aliases keep old links working", () => {
  const mig = read("supabase/migrations/20261007200000_session_slug_aliases.sql");
  it("archives the old slug on EVERY update path (trigger, not app code)", () => {
    expect(mig).toContain("AFTER UPDATE OF slug ON public.sessions");
    expect(mig).toContain("INSERT INTO public.session_slug_aliases(slug, session_id, retired_by)");
  });
  it("never lets a new slug hijack another session's old link", () => {
    expect(mig).toContain("RAISE EXCEPTION 'SLUG_TAKEN'");
  });
  it("is not readable by clients (service role only)", () => {
    expect(mig).toContain("REVOKE ALL ON public.session_slug_aliases FROM PUBLIC, anon, authenticated;");
  });
  it("resolvers fall back to aliases", () => {
    const src = read("src/lib/slug.functions.ts");
    expect(src).toContain('.from("session_slug_aliases")');
    expect(src.match(/findPublicSessionBySlug\(/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it("host UI + MCP can rename the link", () => {
    expect(read("src/components/sessions/ManageSessionSheet.tsx")).toContain("<SessionLinkEditor");
    expect(read("src/lib/mcp/tools/host-edit-session.ts")).toMatch(/slug: z\s*\.string\(\)/);
    expect(read("src/lib/session-host-ops.server.ts")).toContain('fail("slug_taken"');
  });
});

describe("D-053 refund adapter never calls fetch with the adapter as `this`", () => {
  it("invokes fetch with globalThis as receiver", async () => {
    const seen: unknown[] = [];
    const strictFetch = vi.fn(function (this: unknown) {
      seen.push(this);
      if (this !== globalThis && this !== undefined) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response(JSON.stringify({ id: "rf_1", amount_refunded: 1, status: "succeeded" }), { status: 200 }));
    });
    const { HitpayOnlineRefundAdapter } = await import("@/lib/refund/adapters/hitpay-online");
    const a = new HitpayOnlineRefundAdapter({ mode: "sandbox", apiKey: "k", fetchFn: strictFetch as any });
    await a
      .refund({ hitpay_payment_id: "pay_1", amount: 1, currency: "MYR" } as any, 1, "idem-1")
      .catch(() => {});
    expect(strictFetch).toHaveBeenCalled();
    expect(seen.every((t) => t === globalThis)).toBe(true);
  });
});
