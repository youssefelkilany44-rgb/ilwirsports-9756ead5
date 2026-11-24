import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeGetOrder, storeToolResult } from "@/lib/store-order-ops.server";
import { entitlementOnlyFulfilmentRefusal } from "@/lib/store/order-entitlement-fulfilment.server";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, supabaseServiceRole } from "./_admin";

type MerchantOrderDetail = {
  id?: string;
  order_family?: string;
  source_entitlement_present?: boolean;
  items?: Array<{ product?: { kind?: string | null } | null }>;
  entitlements?: unknown[] | null;
  allowed_next_statuses?: string[];
  [key: string]: unknown;
};
const PARCEL_STATES = new Set(["packed", "shipped", "delivered"]);

/**
 * Spec 037 P0: authoritative status transitions are necessary but insufficient
 * as customer-facing recommendations. A Flex League / competition entitlement
 * may be paid while having zero merchandise items. The core update authority
 * already calls entitlementOnlyFulfilmentRefusal; the MCP read projection must
 * obey the SAME helper instead of advertising paid->packed generically.
 *
 * Unknown kinds and failed entitlement lookups fail closed: the absence of
 * a product row isn't proof that a parcel may be shipped.
 */
export function projectOrderFulfilment(
  detail: MerchantOrderDetail,
  hasCompetitionEntitlements: boolean,
) {
  const items = Array.isArray(detail.items) ? detail.items : [];
  const kinds = items.map((item) => item.product?.kind ?? null);
  const sourceReview = detail.order_family === "review" || detail.order_family === "mixed";
  const physicalVerified = !sourceReview && !hasCompetitionEntitlements &&
    Array.isArray(detail.entitlements) &&
    items.length > 0 &&
    kinds.every((kind) => kind === "physical");
  const allDigital = !sourceReview && items.length > 0 &&
    kinds.every((kind) => ["digital_download", "power_up", "external_link"].includes(kind ?? ""));
  const business_domain =
    hasCompetitionEntitlements ? (items.length ? "competition_mixed" : "competition_entitlement") :
    physicalVerified ? "physical_merchandise" :
    allDigital ? "digital_or_entitlement" :
    "unclassified";
  const reportedNext = Array.isArray(detail.allowed_next_statuses) ? detail.allowed_next_statuses : [];
  const allowed_next_statuses = hasCompetitionEntitlements ? [] :
    physicalVerified ? reportedNext : reportedNext.filter((status) => !PARCEL_STATES.has(status));
  return {
    ...detail,
    business_domain,
    line_kinds: [...new Set([...kinds.filter((kind): kind is string => typeof kind === "string"),
      ...(hasCompetitionEntitlements ? ["competition_entitlement"] : [])])],
    allowed_next_statuses,
    parcel_fulfilment_allowed: physicalVerified,
    classification_complete: !sourceReview && (physicalVerified || hasCompetitionEntitlements || allDigital),
    classification_source: "order-entitlement-fulfilment.server + existing order product kinds",
    finance_note: "Payment mode/status in this order is not a captured live merchandise revenue receipt.",
  };
}

export default defineTool({
  name: "store_get_order",
  title: "Store: order detail with fail-closed merchandise/entitlement actions",
  description:
    "Staff only. Full bounded detail of one order (masked contact data) with domain classification before advertising parcel stages. Competition entitlements and mixed baskets may NOT be packed/shipped/delivered as ordinary merchandise; unknown classification also suppresses parcel recommendations. The existing guarded store_update_order_status authority independently validates every write. Never treat sandbox paid orders as verified live captured revenue.",
  inputSchema: { order_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const response = await storeGetOrder(ctx, input);
    if (!response.ok) return storeToolResult(response, "order");

    const detail = response.data as MerchantOrderDetail | null;
    if (!detail || typeof detail !== "object" || !Array.isArray(detail.items)) {
      return errorResult("Order classification is incomplete; no parcel action recommendations available.", "order_classification_unavailable");
    }
    try {
      // Reuse the exact guard invoked by the server's write path. This is
      // a scoped read only, performed AFTER the staff role was verified.
      const refusal = await entitlementOnlyFulfilmentRefusal(supabaseServiceRole(), input.order_id);
      if (typeof detail.source_entitlement_present !== "boolean" || detail.source_entitlement_present !== (refusal !== null)) {
        return errorResult("Order source bindings changed or could not be verified; reload the order.", "order_classification_unavailable");
      }
      return storeToolResult({
        ok: true, data: projectOrderFulfilment(detail, refusal !== null),
      }, "order");
    } catch {
      return errorResult("Could not verify competition entitlements; no parcel action recommendations available.", "order_classification_unavailable");
    }
  },
});
