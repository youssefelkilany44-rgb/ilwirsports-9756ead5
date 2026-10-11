import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Phase C review (Kim, blocker): onProductPublished read the product ONCE, then
 *   1. applySeo wrote   metadata = { ...original, ...seoFill }
 *   2. queueLaunchAnnouncement wrote metadata = { ...original, launched_at }
 * Step 2 was built from the PRE-SEO copy, so it erased every SEO field step 1
 * had just filled, on every product's first publish. Each step was only ever
 * tested alone, so nothing caught the interaction.
 */

const db = vi.hoisted(() => ({
  product: null as Record<string, unknown> | null,
  productUpdates: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => undefined) }));

vi.mock("@/integrations/supabase/client.server", () => {
  const chain = (table: string) => {
    let op: "select" | "update" | "insert" | "upsert" = "select";
    let patch: Record<string, unknown> | null = null;
    const resolve = () => {
      if (table === "products") {
        if (op === "update" && patch && db.product) {
          db.productUpdates.push(patch);
          db.product = { ...db.product, ...patch };
          return { data: [{ id: db.product.id }], error: null };
        }
        return { data: db.product ? { ...db.product } : null, error: null };
      }
      if (table === "profiles_private") return { data: [], error: null };
      return { data: op === "select" ? null : [], error: null };
    };
    const b: any = {
      select: () => b,
      update: (p: Record<string, unknown>) => { op = "update"; patch = p; return b; },
      insert: () => { op = "insert"; return b; },
      upsert: () => { op = "upsert"; return b; },
      eq: () => b, is: () => b, neq: () => b, in: () => b, not: () => b,
      order: () => b, limit: () => b, filter: () => b, contains: () => b,
      maybeSingle: async () => resolve(),
      single: async () => resolve(),
      then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve(resolve()).then(ok, ko),
    };
    return b;
  };
  return {
    supabaseAdmin: {
      from: (t: string) => chain(t),
      rpc: async () => ({ data: null, error: null }),
    },
  };
});

describe("S-019 Phase C: publish effects must not erase the SEO metadata they just wrote", () => {
  beforeEach(() => {
    db.productUpdates = [];
    db.product = {
      id: "11111111-1111-1111-1111-111111111111",
      slug: "obsidian-jersey",
      title: "Obsidian Jersey",
      description: "",
      product_kind: "physical",
      billing_model: "one_time",
      price_cents: 7900,
      currency: "MYR",
      status: "published",
      is_active: true,
      metadata: { owner_note: "keep me" },
      faq: null,
      pillars: null,
    };
  });

  it("final metadata keeps the SEO fill AND the launch stamp AND pre-existing keys", async () => {
    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    await onProductPublished(String(db.product!.id));

    // Precondition: the SEO step really did fill something, otherwise this
    // test would pass vacuously.
    const seoWrite = db.productUpdates.find((u) => {
      const m = u.metadata as Record<string, unknown> | undefined;
      return m && Object.keys(m).some((k) => k.startsWith("seo_"));
    });
    expect(seoWrite, "the SEO step must have written seo_* metadata").toBeDefined();
    const seoKeys = Object.keys(seoWrite!.metadata as object).filter((k) => k.startsWith("seo_"));

    const finalMeta = db.product!.metadata as Record<string, unknown>;
    expect(typeof finalMeta.launched_at).toBe("string");
    expect(finalMeta.owner_note).toBe("keep me");
    // NEGATIVE CONTROL: on the old code the launch stamp is built from the
    // pre-SEO copy and every seo_* key below is gone.
    for (const k of seoKeys) expect(finalMeta[k], `metadata.${k} was erased`).toBeDefined();
  });
});
