// 025 S006 — attach_product_media_with_confirmation: preview, rights refusal, confirm-once, and the rule that
// the product is never published. Real handler and schema; Supabase is an in-memory table fake that applies
// eq filters and records every write. The external image pipeline is stubbed.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/attach-product-media-with-confirmation";

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, any>>>,
  writes: [] as Array<{ table: string; op: string; row?: unknown }>,
  auditError: null as null | { message: string },
  removed: [] as string[],
  seq: 0,
  stored: vi.fn(),
  requireAdmin: vi.fn(async (): Promise<any> => ({ ok: true, userId: "admin-1" })),
}));

vi.mock("@/lib/brand-image-asset.server", () => ({ brandImageAssetForStore: db.stored }));

// 025 S014: the guard is the store-manager one now, so the mock lives on _staff.
vi.mock("@/lib/mcp/tools/_staff", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_staff")>();
  return {
    ...real,
    requireStaff: db.requireAdmin,
    guardStaffError: (g: { code: string; error: string }) => ({
      isError: true,
      structuredContent: { error: { code: g.code, message: g.error } },
    }),
  };
});

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...real,
    requireAdmin: db.requireAdmin,
    guardError: (g: { code: string; error: string }) => ({
      isError: true,
      structuredContent: { error: { code: g.code, message: g.error } },
    }),
    supabaseServiceRole: () => ({
      from: (table: string) => from(table),
      storage: {
        from: () => ({
          remove: async (paths: string[]) => {
            db.removed.push(...paths);
            return { error: null };
          },
        }),
      },
    }),
  };
});

function from(table: string): any {
  const filters: Array<[string, unknown]> = [];
  let op: "select" | "insert" | "delete" = "select";
  let payload: any;
  const rows = () => (db.tables[table] ?? []).filter((r) => filters.every(([col, v]) => r[col] === v));
  const exec = () => {
    if (op === "insert") {
      db.writes.push({ table, op: "insert", row: payload });
      if (table === "store_audit_log") {
        return db.auditError ? { data: null, error: db.auditError } : { data: payload, error: null };
      }
      const row = { id: `img-${++db.seq}`, ...payload };
      (db.tables[table] ??= []).push(row);
      return { data: row, error: null };
    }
    if (op === "delete") {
      const doomed = new Set(rows());
      db.writes.push({ table, op: "delete" });
      db.tables[table] = (db.tables[table] ?? []).filter((r) => !doomed.has(r));
      return { data: null, error: null };
    }
    return { data: rows(), error: null };
  };
  const c: any = {};
  c.select = () => c;
  c.eq = (col: string, v: unknown) => {
    filters.push([col, v]);
    return c;
  };
  c.order = () => c;
  c.limit = () => c;
  c.insert = (row: unknown) => {
    op = "insert";
    payload = row;
    return c;
  };
  c.delete = () => {
    op = "delete";
    return c;
  };
  c.maybeSingle = async () => {
    const { data, error } = exec();
    return { data: Array.isArray(data) ? (data[0] ?? null) : data, error };
  };
  c.single = c.maybeSingle;
  c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(exec()).then(res, rej);
  return c;
}

const PRODUCT = "00000000-0000-4000-8000-000000000042";
const SOURCE = "https://supplier.example.com/photos/tee.jpg";

async function run(input: Record<string, unknown>) {
  const parsed = z.object((tool as any).inputSchema).parse({ product_id: PRODUCT, image_url: SOURCE, ...input });
  return (tool as any).handler(parsed, {} as any);
}

beforeEach(() => {
  db.tables = {
    products: [{ id: PRODUCT, title: "ILWIR Tee", is_active: false, status: "draft", draft_of: null }],
    product_images: [],
    store_audit_log: [],
  };
  db.writes = [];
  db.removed = [];
  db.auditError = null;
  db.seq = 0;
  db.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-1" });
  db.stored.mockReset();
  db.stored.mockResolvedValue({
    brandedUrl: "https://cdn.example.com/store/branded.webp",
    plainUrl: "https://cdn.example.com/store/plain.webp",
    brandedPath: "store/branded.webp",
    plainPath: "store/plain.webp",
  });
});

describe("025 S006 attach_product_media_with_confirmation", () => {
  it("without confirm returns a preview and writes nothing, and never fetches the image", async () => {
    const result = await run({ rights: "owned" });

    const preview = result.structuredContent.media_attachment_preview;
    expect(preview.confirmation_required).toBe(true);
    expect(preview.preview.will_publish).toBe(false);
    expect(db.writes).toHaveLength(0);
    expect(db.stored).not.toHaveBeenCalled();
  });

  it("refuses unknown rights with rights_confirmation_required, even when confirm=true", async () => {
    const result = await run({ confirm: true });

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("rights_confirmation_required");
    expect(db.stored).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  it("refuses a live product before any image work", async () => {
    db.tables.products[0].is_active = true;
    db.tables.products[0].status = "active";

    const result = await run({ rights: "owned", confirm: true });

    expect(result.structuredContent.error.code).toBe("live_product_blocked");
    expect(db.stored).not.toHaveBeenCalled();
  });

  it("with confirm and owned rights, rehosts once, attaches the branded copy, and never publishes the product", async () => {
    const result = await run({ rights: "owned", confirm: true });

    expect(result.isError).toBeFalsy();
    expect(db.stored).toHaveBeenCalledTimes(1);
    const inserted = db.writes.filter((w) => w.table === "product_images" && w.op === "insert");
    expect(inserted).toHaveLength(1);
    expect((inserted[0].row as { url: string }).url).toBe("https://cdn.example.com/store/branded.webp");
    expect((inserted[0].row as { position: number }).position).toBe(0);
    expect(result.structuredContent.media_attachment).toMatchObject({ remained_draft: true, published: false });
    // The product row is never written: no update or insert on products.
    expect(db.writes.filter((w) => w.table === "products")).toHaveLength(0);
    expect(db.tables.products[0].is_active).toBe(false);
    expect(db.tables.products[0].status).toBe("draft");
    expect(db.writes.some((w) => w.table === "store_audit_log" && w.op === "insert")).toBe(true);
  });

  it("the same image confirmed again is not attached twice", async () => {
    await run({ rights: "owned", confirm: true });
    const second = await run({ rights: "owned", confirm: true });

    expect(second.structuredContent.media_attachment.already_attached).toBe(true);
    expect(db.writes.filter((w) => w.table === "product_images" && w.op === "insert")).toHaveLength(1);
  });

  it("if the audit row cannot be written, the attachment is rolled back and the stored files removed", async () => {
    db.auditError = { message: "audit down" };

    const result = await run({ rights: "licensed", confirm: true });

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("audit_failed");
    expect(db.tables.product_images).toHaveLength(0);
    expect(db.removed).toEqual(expect.arrayContaining(["store/branded.webp", "store/plain.webp"]));
  });
});
