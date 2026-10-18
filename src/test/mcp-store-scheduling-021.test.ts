// 021 T040 / FR-023 — schedule instants are typed UTC datetimes or an explicit null, and a due publish_at is
// gated by the same readiness check a manual publish uses, before any preview or write.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { draftPatchSchema } from "@/lib/store-product-schema";

const ROOT = join(__dirname, "..", "..");
const TOOL_SRC = readFileSync(join(ROOT, "src/lib/mcp/tools/store-update-product-draft.ts"), "utf8");

describe("021 T040 schedule instants", () => {
  it("accepts a UTC datetime for publish_at and early_access_until", () => {
    expect(draftPatchSchema.safeParse({ publish_at: "2026-11-01T12:00:00Z" }).success).toBe(true);
    expect(draftPatchSchema.safeParse({ early_access_until: "2026-11-30T23:59:59.000Z" }).success).toBe(true);
  });

  it("accepts an explicit null to clear a schedule", () => {
    expect(draftPatchSchema.safeParse({ publish_at: null, early_access_until: null }).success).toBe(true);
  });

  it("refuses a free-text or calendar-invalid instant", () => {
    expect(draftPatchSchema.safeParse({ publish_at: "tomorrow" }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ publish_at: "2026-13-40T00:00:00Z" }).success).toBe(false);
  });

  it("gates a due publish on readiness before the preview is built", () => {
    // Compare the call sites, not the first textual mention: the readiness gate must come before the preview.
    const gate = TOOL_SRC.indexOf("await assertDuePublishReady(");
    const preview = TOOL_SRC.indexOf("await previewMutation(");
    expect(gate).toBeGreaterThan(-1);
    expect(preview).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(preview);
  });
});
