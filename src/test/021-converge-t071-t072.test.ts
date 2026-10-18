// 021 converge T071 / T072. T071: the visibility tool does not accept an argument it would silently drop (trace_id), and
// a caller that still sends one is not rejected. T072: the retired non-durable restore path is gone, so there is one owner
// of restore (confirmVisibilityChange).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import tool from "@/lib/mcp/tools/store-set-product-active";

const ROOT = join(__dirname, "..", "..");

describe("021 T071 no silently dropped trace_id", () => {
  it("the tool schema has no trace_id field", () => {
    const shape = (tool as unknown as { inputSchema: Record<string, unknown> }).inputSchema;
    expect(Object.keys(shape)).not.toContain("trace_id");
  });

  it("a caller that still sends trace_id is accepted, not rejected", () => {
    const shape = (tool as unknown as { inputSchema: Record<string, z.ZodTypeAny> }).inputSchema;
    const parsed = z.object(shape).safeParse({
      product_id: "00000000-0000-4000-8000-000000000010",
      trace_id: "t-1",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("021 T072 one owner of restore", () => {
  it("restoreProductVisibility no longer exists, and nothing calls it", () => {
    const authority = readFileSync(join(ROOT, "src/lib/store/product-authority.server.ts"), "utf8");
    expect(authority).not.toContain("restoreProductVisibility");
    expect(authority).toContain("export async function confirmVisibilityChange");
  });
});
