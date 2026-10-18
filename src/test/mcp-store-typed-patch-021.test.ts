// 021 T040 / FR-022, FR-024, FR-028 — the MCP draft patch is typed. The allowlist is strict: an unknown key,
// an identity field, a visibility flag or validation intent is refused before anything is read or written.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { draftPatchSchema } from "@/lib/store-product-schema";

const ROOT = join(__dirname, "..", "..");
const TOOL_SRC = () => readFileSync(join(ROOT, "src/lib/mcp/tools/store-update-product-draft.ts"), "utf8");

describe("021 T040 typed draft patch", () => {
  it("accepts a typed content patch", () => {
    expect(draftPatchSchema.safeParse({ title: "Ramadan plan", price_cents: 1900 }).success).toBe(true);
  });

  it("refuses an unknown key rather than passing it to the authority", () => {
    const parsed = draftPatchSchema.safeParse({ title: "x", unexpected_column: 1 });
    expect(parsed.success).toBe(false);
  });

  it("refuses identity, visibility and validation intent, which publish and unpublish own", () => {
    for (const key of ["id", "is_active", "validation_intent", "status", "catalog_visible", "archived_at"]) {
      expect(draftPatchSchema.safeParse({ [key]: key === "is_active" ? true : "value" }).success, key).toBe(false);
    }
  });

  it("refuses an invalid kind and a non-integer price", () => {
    expect(draftPatchSchema.safeParse({ product_kind: "bogus_kind" }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ price_cents: 19.5 }).success).toBe(false);
  });

  it("accepts null to clear a nullable field", () => {
    expect(draftPatchSchema.safeParse({ description: null, metadata: null }).success).toBe(true);
  });

  it("validates customer_input_schema through the shared personalization parser", () => {
    expect(draftPatchSchema.safeParse({ customer_input_schema: { fields: "not-a-list" } }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ customer_input_schema: null }).success).toBe(true);
  });

  it("the tool is typed by the schema and no longer accepts an unrestricted record", () => {
    expect(TOOL_SRC()).toContain("draftPatchSchema");
    expect(TOOL_SRC()).not.toContain("z.record(z.any())");
  });

  it("the tool writes only through the confirm protocol and no longer adds a second audit row", () => {
    expect(TOOL_SRC()).toContain("confirmMutation(");
    expect(TOOL_SRC()).not.toContain("logAdminMutation");
  });
});
