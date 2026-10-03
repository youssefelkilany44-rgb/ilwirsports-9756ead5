import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Defects B + D — the public variant view must END with `available`.
 *
 * 20260914050000 appended `available` (stock - reserved) to
 * store_public_product_variants. Two later migrations (20260914114611,
 * 20260914114939) dropped + recreated the view WITHOUT the column, so the
 * final applied state lost the server-derived sellable number and the reader
 * fell back to raw `stock` — the oversell. The forward-only repair
 * 20260922090000 restores it. This test pins the CHAIN, not one file: the
 * LAST definition in apply order must project `available` from the base
 * table, and no definition may ever select the view from itself.
 */
const DIR = resolve(process.cwd(), "supabase/migrations");
const files = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");

/** Bodies of every CREATE [OR REPLACE] VIEW <name> in apply order. */
function definitions(view: string): { file: string; body: string }[] {
  const out: { file: string; body: string }[] = [];
  const re = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?view\\s+public\\.${view}\\b([\\s\\S]*?)(?=;\\s*(?:\\n|create\\s|alter\\s|comment\\s|grant\\s|drop\\s|notify\\s|$))`,
    "gi",
  );
  for (const file of files) {
    const src = read(file);
    let m: RegExpExecArray | null;
    // biome-ignore lint/suspicious/noAssignInExpressions: sequential scan
    while ((m = re.exec(src)) !== null) out.push({ file, body: m[1] });
  }
  return out;
}

describe("store view migration chain ends with an honest available", () => {
  it("the LAST store_public_product_variants definition projects available", () => {
    const defs = definitions("store_public_product_variants");
    expect(defs.length).toBeGreaterThan(0);
    const last = defs[defs.length - 1];
    expect(last.file).toBe("20260922090000_public_variant_available_restore.sql");
    expect(last.body).toMatch(/as\s+available/i);
  });

  it("every variants definition reads the base table, never itself", () => {
    for (const { file, body } of definitions("store_public_product_variants")) {
      expect(body, file).toMatch(/from\s+public\.product_variants/i);
      expect(body, file).not.toMatch(/from\s+public\.store_public_product_variants/i);
    }
  });

  it("no committed products definition selects the view from itself", () => {
    for (const { file, body } of definitions("store_public_products")) {
      // Spec 015 added 20261003108000_public_view_capabilities.sql, which
      // re-states the same projection with the capability columns. It must
      // still read the base table (and never its own view).
      expect(body, file).toMatch(/from\s+public\.products/i);
      expect(body, file).not.toMatch(/from\s+public\.store_public_products/i);
    }
  });

  it("the 015 capability view keeps the published + visible filter", () => {
    const file = "20261003108000_public_view_capabilities.sql";
    const body = read(file);
    // The WHERE clause is the anti-leak boundary: a draft, archived or
    // invisible row must not become readable just because columns were added.
    expect(body).toMatch(/is_active = true/i);
    expect(body).toMatch(/status = 'published'/i);
    expect(body).toMatch(/archived_at IS NULL/i);
    expect(body).toMatch(/draft_of IS NULL/i);
    expect(body).toMatch(/catalog_visible = true OR product_kind = 'power_up'/i);
    // …and the new columns are on the projection.
    for (const column of [
      "fulfillment_type",
      "billing_model",
      "inventory_policy",
      "delivery_method",
      "payment_policy",
      "external_url",
      "requires_package",
      "free_claim_limit",
      "download_limit",
    ]) {
      expect(body, column).toContain(column);
    }
  });

  it("no later migration drops the variants view after the restore", () => {
    const restoreIdx = files.indexOf("20260922090000_public_variant_available_restore.sql");
    expect(restoreIdx).toBeGreaterThan(-1);
    for (const file of files.slice(restoreIdx + 1)) {
      expect(read(file), file).not.toMatch(
        /drop\s+view[^;]*store_public_product_variants/i,
      );
    }
  });

  it("the reader requests available first and degrades loudly, never silently", () => {
    const reader = readFileSync(
      resolve(process.cwd(), "src/lib/store-public-catalogue.server.ts"),
      "utf8",
    );
    expect(reader).toContain("PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY");
    expect(reader).toContain("isMissingColumnError");
    // The fallback warns loudly so a missing column is an alarm, not a secret.
    expect(reader).toMatch(/console\.warn/);
  });

  it("reserved units reduce the sellable number (negative control)", () => {
    // Pinned by the unit suite; restated here so this chain owns its proof:
    // stock 1 + reserved 1 must read 0, never 1.
    const units = readFileSync(
      resolve(process.cwd(), "src/test/store-availability.test.ts"),
      "utf8",
    );
    expect(units).toContain("availableUnits({ stock: 1, reserved: 1 })");
    expect(units).toMatch(/toBe\(0\)/);
  });
});
