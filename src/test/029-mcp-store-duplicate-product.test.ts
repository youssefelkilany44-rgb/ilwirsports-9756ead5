import { beforeEach, describe, expect, it, vi } from "vitest";
import duplicateProduct from "@/lib/mcp/tools/store-duplicate-product";

/**
 * Store future-proof Phase 1 (PR C) — `store_duplicate_product` wraps the
 * admin duplicateProduct action: copy the product row only, force draft
 * visibility through the product authority, resolve a unique "<slug>-copy"
 * slug, audit the write. Staff-gated; never publishes.
 */

const staff = vi.hoisted(() => ({ requireStaff: vi.fn() }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: staff.requireStaff,
  guardStaffError: () => ({ isError: true, content: [{ type: "text", text: "staff required" }] }),
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

const authority = vi.hoisted(() => ({ createProductDraft: vi.fn() }));
vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: authority.createProductDraft,
}));

const SOURCE = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "club-training-bib",
  title: "Club Training Bib",
  price_cents: 1500,
  currency: "MYR",
  product_kind: "physical",
  is_active: true,
  status: "published",
  catalog_visible: true,
  publish_at: "2026-01-01T00:00:00Z",
  created_at: "2025-12-01T00:00:00Z",
  updated_at: "2025-12-02T00:00:00Z",
  version_id: "22222222-2222-4222-8222-222222222222",
  draft_of: null,
};

const db = vi.hoisted(() => ({
  source: { data: null as unknown, error: null as unknown },
  slugs: { data: [] as Array<{ slug: string }>, error: null as unknown },
  auditInserts: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...actual,
    supabaseServiceRole: () => ({
      from: (table: string) => {
        if (table === "products") {
          return {
            select: (cols: string) => {
              if (cols === "*") {
                return { eq: () => ({ maybeSingle: async () => db.source }) };
              }
              return Promise.resolve(db.slugs);
            },
          };
        }
        if (table === "store_audit_log") {
          return {
            insert: async (row: Record<string, unknown>) => {
              db.auditInserts.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`unexpected table ${table}`);
      },
    }),
  };
});

const handler = (duplicateProduct as unknown as { handler: (i: unknown, c: unknown) => Promise<unknown> }).handler;
const PRODUCT_ID = SOURCE.id;

beforeEach(() => {
  staff.requireStaff.mockResolvedValue({ ok: true, userId: "staff-1", role: "admin" });
  authority.createProductDraft.mockReset();
  authority.createProductDraft.mockImplementation(async (payload: Record<string, unknown>) => ({
    ...payload,
    id: "33333333-3333-4333-8333-333333333333",
    is_active: false,
    status: "draft",
    catalog_visible: false,
  }));
  db.source = { data: SOURCE, error: null };
  db.slugs = { data: [{ slug: "club-training-bib" }, { slug: "club-training-bib-copy" }], error: null };
  db.auditInserts = [];
});

describe("store_duplicate_product", () => {
  it("copies the row into the authority with a copy title and the next free -copy slug", async () => {
    const output = (await handler({ product_id: PRODUCT_ID }, {})) as { isError?: boolean };
    expect(output.isError).toBeUndefined();
    expect(authority.createProductDraft).toHaveBeenCalledTimes(1);
    const payload = authority.createProductDraft.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.slug).toBe("club-training-bib-copy-2");
    expect(payload.title).toBe("Club Training Bib (copy)");
    expect(payload.publish_at).toBeNull();
    // Identity/system columns never carry over.
    for (const key of ["id", "created_at", "updated_at", "version_id", "draft_of"]) {
      expect(payload, key).not.toHaveProperty(key);
    }
    // Content columns do.
    expect(payload.price_cents).toBe(1500);
    expect(payload.product_kind).toBe("physical");
  });

  it("passes the staff actor to the authority so draft visibility is forced and audited", async () => {
    await handler({ product_id: PRODUCT_ID }, {});
    const ctx = authority.createProductDraft.mock.calls[0][1] as { userId: string };
    expect(ctx.userId).toBe("staff-1");
    const audit = db.auditInserts.find((row) => row.action === "mcp.store_duplicate_product");
    expect(audit).toBeDefined();
    expect((audit?.after as Record<string, unknown>).source_id).toBe(PRODUCT_ID);
  });

  it("refuses a non-staff caller before touching the database", async () => {
    staff.requireStaff.mockResolvedValue({ ok: false, reason: "not_staff" });
    const output = (await handler({ product_id: PRODUCT_ID }, {})) as { isError?: boolean };
    expect(output.isError).toBe(true);
    expect(authority.createProductDraft).not.toHaveBeenCalled();
    expect(db.auditInserts).toHaveLength(0);
  });

  it("returns not_found for an unknown product", async () => {
    db.source = { data: null, error: null };
    const output = (await handler({ product_id: PRODUCT_ID }, {})) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(output.isError).toBe(true);
    expect(output.content[0].text).toContain("[not_found]");
    expect(authority.createProductDraft).not.toHaveBeenCalled();
  });

  it("falls back to <slug>-copy when no copy exists yet", async () => {
    db.slugs = { data: [{ slug: "club-training-bib" }], error: null };
    await handler({ product_id: PRODUCT_ID }, {});
    const payload = authority.createProductDraft.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.slug).toBe("club-training-bib-copy");
  });
});
