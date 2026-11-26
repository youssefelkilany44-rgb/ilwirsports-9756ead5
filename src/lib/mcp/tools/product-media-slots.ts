import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import {
  productMediaSlotIdSchema,
  productMediaSlotRequest,
  productMediaSlotReceiptInput,
  productMediaSlotStateSchema,
  productMediaSlotPreviewSchema,
  productMediaSlotConfirmSchema,
  productMediaSlotReceiptSchema,
} from "@/lib/store/product-media-slots";
const failure = () =>
  errorResult(
    "Product media slot request refused or unavailable. Read saved revision or reconcile the request receipt before trying again.",
    "media_slot_refused",
  );
export const getProductMediaSlotsTool = defineTool({
  name: "store_get_product_media_slots",
  title: "Read independent product artwork assignments",
  description:
    "Store staff only. Read exact product ID, owned gallery image and variant IDs, saved slot revisions and source asset IDs. Existing grid, gallery and poster remain in store_manage_product_media.",
  inputSchema: productMediaSlotIdSchema.shape,
  outputSchema: { slots: productMediaSlotStateSchema },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async ({ productId }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/product-media-slots.server")
        ).getProductMediaSlots(g.userId, productId),
        "slots",
      );
    } catch {
      return failure();
    }
  },
});
export const productMediaSlotTool = defineTool({
  name: "store_product_media_slot",
  title: "Preview or confirm independent artwork slot change",
  description:
    "Store staff only. Specify exact product ID, slot key (variant:<UUID> for a variant), expected revision, request ID and either one verified asset/gallery ID or both null to clear. Preview without token, then confirm the exact returned request including sourceKey and token. A receipt records the applied assignment; read current state separately before claiming public visibility. Retry the identical approved request; an expired token can only recover an exact committed receipt, never write.",
  inputSchema: { request: productMediaSlotRequest, token: z.string().max(512).optional() },
  outputSchema: {
    preview: productMediaSlotPreviewSchema.optional(),
    result: productMediaSlotConfirmSchema.optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ request, token }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    try {
      const service = await import("@/lib/store/product-media-slots.server");
      return jsonResult(
        token
          ? await service.confirmProductMediaSlot(g.userId, request, token)
          : await service.previewProductMediaSlot(g.userId, request),
        token ? "result" : "preview",
      );
    } catch {
      return failure();
    }
  },
});
export const getProductMediaSlotReceiptTool = defineTool({
  name: "store_get_product_media_slot_receipt",
  title: "Recover artwork slot mutation receipt",
  description:
    "Store staff only. Lookup an exact request ID from this actor and product. A missing receipt is not proof a pending write failed. Never create a new request before reconciliation.",
  inputSchema: productMediaSlotReceiptInput.shape,
  outputSchema: { receipt: productMediaSlotReceiptSchema.nullable() },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/product-media-slots.server")
        ).getProductMediaSlotReceipt(g.userId, input),
        "receipt",
      );
    } catch {
      return failure();
    }
  },
});
