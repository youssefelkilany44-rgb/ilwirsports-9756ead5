import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { classifyToolError } from "../_telemetry";
import {
  deliveryMethodSchema,
  fulfillmentTypeSchema,
  inventoryPolicySchema,
  paymentPolicySchema,
} from "@/lib/store-product-schema";
import {
  contractToProductFields,
  describeProductContract,
  formatProductContractErrors,
  parseProductCreateInput,
} from "@/lib/store/product-contract";

function safeDatabaseError(error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: "Could not create the product draft." });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_create_product_draft: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "store_create_product_draft",
  title: "Create a product draft (inactive)",
  description:
    "Staff only (admin/super_admin/store_manager). Creates an INACTIVE product draft via the product authority — visibility is forced off, never inferred. Every call is audited. Never invent price, stock, images, or identifiers: omit what the admin did not provide. " +
    describeProductContract(),
  inputSchema: {
    title: z.string().min(1).max(150),
    slug: z.string().min(1).max(120),
    description: z.string().min(1).max(8000).optional(),
    price_cents: z.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
    product_kind: z.enum(["physical", "digital_download", "external_link", "power_up"]).optional(),
    billing_model: z.enum(["one_time", "free"]).optional(),
    // C2-07 — the capability atoms the resolver actually reads. Without these a
    // caller could not create a service or entitlement product at all; they had
    // to create a draft and patch it in a second call.
    fulfillment_type: fulfillmentTypeSchema.optional(),
    inventory_policy: inventoryPolicySchema.optional(),
    delivery_method: deliveryMethodSchema.optional(),
    payment_policy: paymentPolicySchema.optional(),
    requires_package: z.boolean().optional(),
    free_claim_limit: z.number().int().min(1).max(100).optional(),
    download_limit: z.number().int().min(1).max(100).optional(),
    external_url: z.string().url().max(2048).optional(),
    metadata: z
      .object({ power_up: z.object({ multiplier: z.number(), duration_hours: z.number().int() }) })
      .optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const { createProductDraft } = await import("@/lib/store/product-authority.server");
    const { metadata, ...rest } = input as Record<string, unknown>;
    // Parse with the T101 contract so every field is either persisted or
    // refused by name — nothing is silently dropped. `metadata.power_up` is the
    // persisted shape; the contract takes it as `power_up`. Undefined keys are
    // dropped first so an absent optional field is not read as an unknown key.
    const powerUp = (metadata as { power_up?: unknown } | undefined)?.power_up;
    const cleaned = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const parsed = parseProductCreateInput(powerUp !== undefined ? { ...cleaned, power_up: powerUp } : cleaned);
    if (!parsed.ok) return errorResult(formatProductContractErrors(parsed.errors), "invalid_product");
    const fields = contractToProductFields(parsed.value);
    try {
      const row = (await createProductDraft(fields, {
        supabase: supabaseServiceRole() as never,
        userId: guard.userId,
      })) as Record<string, unknown>;
      return jsonResult(withAuditOutcome(row, { product_id: row?.id ?? null, draft: row }), "product_draft");
    } catch (e) {
      return safeDatabaseError(e);
    }
  },
});
