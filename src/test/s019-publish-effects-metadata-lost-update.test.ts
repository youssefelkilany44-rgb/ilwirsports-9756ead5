import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Publish effects must merge generated fields into the latest product row so
 * a concurrent owner edit cannot be erased by a stale metadata snapshot.
 */

const db = vi.hoisted(() => ({
  product: null as Record<string, unknown> | null,
  productUpdates: [] as Array<Record<string, unknown>>,
  audienceRows: [] as Array<{ id: string }>,
  auditRows: [] as Array<Record<string, unknown>>,
  claimResults: [] as boolean[],
  notifyResult: null as Record<string, unknown> | null,
  notifyThrows: false,
  notifyCalls: 0,
  auditFails: false,
  productReadCount: 0,
  ownerEditBeforeSeoWrite: false,
  ownerEditAfterSecondRead: false,
}));

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn(async () => {
    db.notifyCalls += 1;
    if (db.notifyThrows) throw new Error("ambiguous send result");
    return db.notifyResult;
  }),
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const chain = (table: string) => {
    let op: "select" | "update" | "insert" | "upsert" = "select";
    let patch: Record<string, unknown> | null = null;
    let payload: Record<string, unknown> | null = null;
    let selected = false;
    const resolve = () => {
      if (table === "products") {
        if (op === "update" && patch && db.product && !selected) {
          if (db.ownerEditBeforeSeoWrite && patch.metadata) {
            const currentMetadata = db.product.metadata as Record<string, unknown>;
            db.product = {
              ...db.product,
              metadata: { ...currentMetadata, owner_concurrent_edit: "keep this" },
            };
            db.ownerEditBeforeSeoWrite = false;
          }
          db.productUpdates.push(patch);
          db.product = { ...db.product, ...patch };
          return { data: [{ id: db.product.id }], error: null };
        }
        return { data: db.product ? { ...db.product } : null, error: null };
      }
      if (table === "profiles_private") return { data: db.audienceRows, error: null };
      if (table === "store_audit_log") {
        if (payload && !db.auditFails) db.auditRows.push(payload);
        return {
          data: [],
          error: db.auditFails ? { message: "audit unavailable" } : null,
        };
      }
      return { data: op === "select" ? null : [], error: null };
    };
    const b: any = {
      select: () => {
        selected = true;
        return b;
      },
      update: (p: Record<string, unknown>) => {
        op = "update";
        patch = p;
        return b;
      },
      insert: (p: Record<string, unknown>) => {
        op = "insert";
        payload = p;
        return b;
      },
      upsert: () => {
        op = "upsert";
        return b;
      },
      eq: () => b,
      is: () => b,
      neq: () => b,
      in: () => b,
      not: () => b,
      order: () => b,
      limit: () => b,
      filter: () => b,
      contains: () => b,
      maybeSingle: async () => {
        if (table === "products" && op === "update" && selected) {
          const wonClaim = db.claimResults.shift() ?? true;
          if (!wonClaim || !patch || !db.product) return { data: null, error: null };
          db.productUpdates.push(patch);
          db.product = { ...db.product, ...patch };
          return { data: { id: db.product.id }, error: null };
        }
        if (table === "products" && op === "select") {
          db.productReadCount += 1;
          const snapshot = resolve();
          if (db.productReadCount === 2 && db.ownerEditAfterSecondRead && db.product) {
            const currentMetadata = db.product.metadata as Record<string, unknown>;
            db.product = {
              ...db.product,
              metadata: { ...currentMetadata, owner_concurrent_edit: "keep this too" },
            };
            db.ownerEditAfterSecondRead = false;
          }
          return snapshot;
        }
        return resolve();
      },
      single: async () =>
        table === "articles" ? { data: { id: "article-1" }, error: null } : resolve(),
      then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve(resolve()).then(ok, ko),
    };
    return b;
  };
  return {
    supabaseAdmin: {
      from: (t: string) => chain(t),
      rpc: async (name: string, args: Record<string, unknown>) => {
        if (name === "apply_product_seo_patch") {
          if (!db.product) return { data: { ok: false, applied: [] }, error: null };
          let current = db.product.metadata as Record<string, unknown>;
          if (db.ownerEditBeforeSeoWrite) {
            current = { ...current, owner_concurrent_edit: "keep this" };
            db.ownerEditBeforeSeoWrite = false;
          }
          const metadataPatch = args.p_metadata_patch as Record<string, unknown>;
          const applied = Object.keys(metadataPatch);
          const next: Record<string, unknown> = { ...current };
          for (const [key, value] of Object.entries(metadataPatch)) {
            const old = next[key];
            if (old === null || old === undefined || (typeof old === "string" && !old.trim())) {
              next[key] = value;
            }
          }
          const faq = args.p_faq ?? db.product.faq;
          const pillars = args.p_pillars ?? db.product.pillars;
          if (args.p_faq != null && db.product.faq == null) applied.push("faq");
          if (args.p_pillars != null && db.product.pillars == null) applied.push("pillars");
          db.product = { ...db.product, metadata: next, faq, pillars };
          db.productUpdates.push({ metadata: next });
          return { data: { ok: true, applied }, error: null };
        }
        if (name === "claim_product_launch_announcement") {
          if (!db.product) return { data: { claimed: false, reason: "product_not_found" }, error: null };
          const forced = db.claimResults.shift();
          const current = db.product.metadata as Record<string, unknown>;
          if (forced === false || (typeof current.launched_at === "string" && current.launched_at)) {
            return { data: { claimed: false, reason: "already_claimed" }, error: null };
          }
          const next = { ...current, launched_at: "2026-11-02T00:00:00.000Z" };
          db.product = { ...db.product, metadata: next };
          db.productUpdates.push({ metadata: next });
          return { data: { claimed: true, launched_at: next.launched_at }, error: null };
        }
        return { data: null, error: null };
      },
    },
  };
});

describe("S-019 Phase C: publish effects must not erase the SEO metadata they just wrote", () => {
  beforeEach(() => {
    db.productUpdates = [];
    db.audienceRows = [];
    db.auditRows = [];
    db.claimResults = [];
    db.notifyResult = {
      attempted: 0,
      history: 0,
      tokens: 0,
      pushed: 0,
      emailed: 0,
      skipped: 0,
      failed: 0,
      steps: [],
    };
    db.notifyThrows = false;
    db.notifyCalls = 0;
    db.auditFails = false;
    db.productReadCount = 0;
    db.ownerEditBeforeSeoWrite = false;
    db.ownerEditAfterSecondRead = false;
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
      catalog_visible: true,
      archived_at: null,
      metadata: { owner_note: "keep me" },
      faq: null,
      pillars: null,
    };
  });

  it.each([{catalog_visible:false}, {is_active:false}, {status:"draft"}, {archived_at:"2026-11-24"}])("refuses effects for nonpublic source %j", async (patch) => {
    db.product = { ...db.product, ...patch };
    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const result = await onProductPublished(String(db.product!.id));
    expect(result.failed).toContain("not_public");
    expect(db.productUpdates).toHaveLength(0);
    expect(db.notifyCalls).toBe(0);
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
    // Atomic launch stamping must preserve the SEO fields written by the patch.
    for (const k of seoKeys) expect(finalMeta[k], `metadata.${k} was erased`).toBeDefined();
  });

  it("preserves concurrent owner metadata edits made after the SEO snapshot", async () => {
    db.ownerEditBeforeSeoWrite = true;

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    await onProductPublished(String(db.product!.id));

    expect((db.product!.metadata as Record<string, unknown>).owner_concurrent_edit).toBe("keep this");
  });

  it("preserves concurrent owner metadata edits made after the launch snapshot", async () => {
    db.ownerEditAfterSecondRead = true;

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    await onProductPublished(String(db.product!.id));

    expect((db.product!.metadata as Record<string, unknown>).owner_concurrent_edit).toBe("keep this too");
  });

  it("reports zero tokens without claiming a queued launch and suppresses retry", async () => {
    db.audienceRows = [{ id: "user-1" }];
    db.notifyResult = {
      attempted: 1,
      history: 1,
      tokens: 0,
      pushed: 0,
      emailed: 0,
      skipped: 0,
      failed: 0,
      steps: [
        { step: "load_tokens", ok: true },
        { step: "send_fcm", ok: true },
      ],
    };

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const result = await onProductPublished(String(db.product!.id));

    expect(result.ok).toBe(false);
    expect(result.failed).toContain("launch");
    expect(result.steps.launch).toMatchObject({
      status: "no_push_tokens",
      pushed: 0,
      email_fallback_suppressed: true,
      retry_suppressed: true,
      audit_recorded: true,
    });
    expect(db.auditRows.find((row) => row.action === "store.launch_queued")).toBeUndefined();
    expect(
      db.auditRows.find((row) => row.action === "store.launch_delivery_result")?.after,
    ).toMatchObject({
      status: "no_push_tokens",
      retry_suppressed: true,
    });
  });

  it("reports push failures and never retries after the one-time attempt is claimed", async () => {
    db.audienceRows = [{ id: "user-1" }];
    db.notifyResult = {
      attempted: 1,
      history: 1,
      tokens: 1,
      pushed: 0,
      emailed: 0,
      skipped: 0,
      failed: 1,
      steps: [
        { step: "load_tokens", ok: true },
        { step: "send_fcm", ok: false },
      ],
    };

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const first = await onProductPublished(String(db.product!.id));
    const callsAfterFirst = db.notifyCalls;
    const replay = await onProductPublished(String(db.product!.id));

    expect(first.ok).toBe(false);
    expect(first.failed).toContain("launch");
    expect(first.steps.launch).toMatchObject({ status: "push_failed", retry_suppressed: true });
    expect(replay.steps.launch).toMatchObject({
      status: "already_attempted",
      retry_suppressed: true,
    });
    expect(db.notifyCalls).toBe(callsAfterFirst);
    expect(db.auditRows.find((row) => row.action === "store.launch_queued")).toBeUndefined();
  });

  it("reports a delivered push with failed audit and suppresses blind retry", async () => {
    db.audienceRows = [{ id: "user-1" }];
    db.auditFails = true;
    db.notifyResult = {
      attempted: 1,
      history: 1,
      tokens: 1,
      pushed: 1,
      emailed: 0,
      skipped: 0,
      failed: 0,
      steps: [
        { step: "load_prefs", ok: true },
        { step: "send_fcm", ok: true },
      ],
    };

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const first = await onProductPublished(String(db.product!.id));
    const callsAfterFirst = db.notifyCalls;
    const replay = await onProductPublished(String(db.product!.id));

    expect(first.ok).toBe(false);
    expect(first.failed).toContain("launch");
    expect(first.steps.launch).toMatchObject({
      status: "sent_to_fcm",
      pushed: 1,
      audit_recorded: false,
      retry_suppressed: true,
    });
    expect(replay.steps.launch).toMatchObject({
      status: "already_attempted",
      retry_suppressed: true,
    });
    expect(db.notifyCalls).toBe(callsAfterFirst);
    expect(db.auditRows.find((row) => row.action === "store.launch_queued")).toBeUndefined();
  });

  it("does not send when a concurrent publish did not win the conditional claim", async () => {
    db.audienceRows = [{ id: "user-1" }];
    db.claimResults = [false];

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const result = await onProductPublished(String(db.product!.id));

    expect(result.ok).toBe(false);
    expect(result.steps.launch).toMatchObject({
      status: "already_claimed",
      retry_suppressed: true,
    });
    expect(db.notifyCalls).toBe(0);
    expect(db.auditRows.find((row) => row.action === "store.launch_queued")).toBeUndefined();
  });

  it("allows at most one notification attempt across overlapping publish effects", async () => {
    db.audienceRows = [{ id: "user-1" }];
    db.claimResults = [true, false];
    db.notifyResult = {
      attempted: 1,
      history: 1,
      tokens: 1,
      pushed: 1,
      emailed: 0,
      skipped: 0,
      failed: 0,
      steps: [
        { step: "load_prefs", ok: true },
        { step: "send_fcm", ok: true },
      ],
    };

    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const [first, second] = await Promise.all([
      onProductPublished(String(db.product!.id)),
      onProductPublished(String(db.product!.id)),
    ]);

    expect(db.notifyCalls).toBe(1);
    expect(
      [first.steps.launch, second.steps.launch].filter(
        (step) => (step as { status?: string } | undefined)?.status === "sent_to_fcm",
      ),
    ).toHaveLength(1);
    expect(
      [first.steps.launch, second.steps.launch].every(
        (step) => (step as { retry_suppressed?: boolean } | undefined)?.retry_suppressed === true,
      ),
    ).toBe(true);
  });
});
