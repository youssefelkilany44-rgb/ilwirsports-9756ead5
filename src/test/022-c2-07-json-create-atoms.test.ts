import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import createFromJson from "@/lib/mcp/tools/store-create-product-from-json";
import createDraft from "@/lib/mcp/tools/store-create-product-draft";
import {
  deliveryMethodSchema,
  fulfillmentTypeSchema,
  inventoryPolicySchema,
  paymentPolicySchema,
} from "@/lib/store-product-schema";

/**
 * C2-07 follow-up — `store_create_product_from_json` must advertise the same
 * capability atoms as `store_create_product_draft`. Before this, a caller could
 * create a service or entitlement through the draft tool but not through the
 * one-shot JSON tool, which is the tool the assistant is told to use first.
 *
 * The atoms are pinned three ways: the schema accepts them and refuses unknown
 * values by name, the schema uses the very same shared enum objects as the draft
 * tool, and a supplied atom reaches the product the create would write.
 */

const staff = vi.hoisted(() => ({ requireStaff: vi.fn() }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: staff.requireStaff,
  guardStaffError: () => ({ isError: true }),
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...actual,
    // The slug lookup is the only read a dry run makes; it finds no taken slug.
    supabaseServiceRole: () => ({
      from: () => ({ select: () => ({ like: async () => ({ data: [], error: null }) }) }),
    }),
  };
});

const jsonShape = createFromJson.inputSchema as z.ZodRawShape;
const schema = z.object(jsonShape);
const productSchema = (jsonShape.product as z.ZodObject<z.ZodRawShape>).shape;
const draftSchema = createDraft.inputSchema as z.ZodRawShape;
const BASE = { title: "Club Training Bib", price_cents: 1500, currency: "MYR", kind: "physical", images: [], variants: [] };
const ATOMS = {
  fulfillment_type: "service",
  inventory_policy: "unlimited",
  delivery_method: "download",
  payment_policy: "external_provider",
} as const;

beforeEach(() => {
  staff.requireStaff.mockResolvedValue({ ok: true, userId: "staff-1", role: "admin" });
});

function dryRunPayload(output: unknown): Record<string, unknown> {
  const text = (output as { content: Array<{ text: string }> }).content[0].text;
  return (JSON.parse(text) as { would_create: Record<string, unknown> }).would_create;
}

describe("store_create_product_from_json advertises the capability atoms", () => {
  it("accepts every atom inside product", () => {
    const parsed = schema.parse({ product: { ...BASE, ...ATOMS }, dry_run: true });
    expect(parsed.product).toMatchObject(ATOMS);
  });

  it("uses the same shared enum objects as store_create_product_draft", () => {
    const shared = {
      fulfillment_type: fulfillmentTypeSchema,
      inventory_policy: inventoryPolicySchema,
      delivery_method: deliveryMethodSchema,
      payment_policy: paymentPolicySchema,
    };
    for (const [key, enumSchema] of Object.entries(shared)) {
      const jsonField = productSchema[key] as z.ZodOptional<z.ZodTypeAny>;
      const draftField = draftSchema[key] as z.ZodOptional<z.ZodTypeAny>;
      expect(jsonField.unwrap(), key).toBe(enumSchema);
      expect(draftField.unwrap(), key).toBe(enumSchema);
    }
  });

  it("refuses an unknown atom value and names the field", () => {
    const result = schema.safeParse({ product: { ...BASE, fulfillment_type: "telepathy" }, dry_run: true });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.join(".") === "product.fulfillment_type")).toBe(true);
    }
  });
});

describe("a supplied atom reaches the product the create writes", () => {
  it("forwards every supplied atom into the dry-run product", async () => {
    const input = schema.parse({ product: { ...BASE, ...ATOMS }, dry_run: true });
    const output = await (createFromJson as { handler: (i: unknown, c: unknown) => Promise<unknown> }).handler(input, {});
    expect(dryRunPayload(output)).toMatchObject(ATOMS);
  });

  it("omits atoms the owner did not give, so the kind default still applies", async () => {
    const input = schema.parse({ product: { ...BASE }, dry_run: true });
    const output = await (createFromJson as { handler: (i: unknown, c: unknown) => Promise<unknown> }).handler(input, {});
    const created = dryRunPayload(output);
    expect(created).not.toHaveProperty("fulfillment_type");
    expect(created).not.toHaveProperty("inventory_policy");
    expect(created).not.toHaveProperty("delivery_method");
    expect(created).not.toHaveProperty("payment_policy");
  });
});
