import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeBulkUpdateProducts, storeToolResult } from "@/lib/store-order-ops.server";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "store_bulk_update_products",
  title: "Store: bulk edit products",
  description:
    "Staff only. Edit prices/tags or unpublish up to 50 products with the existing plan_hash preview and confirmation. Publication is separate: set only active=true with up to 10 product IDs to obtain independently signed publication previews; approve them and call again with confirm=true and matching publication_commands. Each product has its own atomic receipt and readback; partial outcomes are explicit. Save field changes before requesting publication previews. Never invent prices or infer publication from a plan hash.",
  inputSchema: {
    product_ids: z.array(z.string().uuid()).min(1).max(50),
    set: z
      .object({
        active: z.boolean().optional(),
        price_cents: z.number().int().min(0).optional(),
        compare_at_cents: z.number().int().min(0).nullable().optional(),
        tags_add: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      })
      .strict()
      .refine((s) => Object.keys(s).length > 0, "set must not be empty"),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
    plan_hash: z.string().length(64).optional(),
    publication_commands: z
      .array(
        z
          .object({
            product_id: z.string().uuid(),
            confirm_token: z.string().min(1).max(512),
          })
          .strict(),
      )
      .min(1)
      .max(10)
      .optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (input.set.active !== true) {
      if (input.publication_commands)
        return errorResult("Publication commands require set={active:true}.", "invalid_input");
      return storeToolResult(await storeBulkUpdateProducts(ctx, input), "bulk_update");
    }
    if (Object.keys(input.set).some((key) => key !== "active"))
      return errorResult(
        "Save field changes in a separate bulk edit, then preview publication of the saved products.",
        "separate_publication_required",
      );
    const ids = input.product_ids;
    if (ids.length > 10 || new Set(ids).size !== ids.length)
      return errorResult("Publication batches require 1–10 distinct product IDs.", "invalid_input");
    const commands = input.publication_commands;
    if (
      commands &&
      (input.confirm !== true ||
        input.dry_run ||
        commands.length !== ids.length ||
        new Set(commands.map((command) => command.product_id)).size !== ids.length ||
        commands.some((command) => !ids.includes(command.product_id)))
    )
      return errorResult(
        "Confirm requires exactly one publication token for each selected product and dry_run=false.",
        "invalid_input",
      );
    const authority = await import("@/lib/store/product-authority.server");
    const authorityContext = { supabase: supabaseServiceRole() as never, userId: guard.userId };
    const items = [];
    // Small independent batches bound Worker time and make partial results explicit.
    for (let offset = 0; offset < ids.length; offset += 3) {
      items.push(
        ...(await Promise.all(
          ids.slice(offset, offset + 3).map(async (productId) => {
            try {
              const command = commands?.find((item) => item.product_id === productId);
              const result = command
                ? await authority.publishProduct(
                    { productId, confirmToken: command.confirm_token },
                    authorityContext,
                  )
                : await authority.previewProductPublication({ productId }, authorityContext);
              return { product_id: productId, result, error: null };
            } catch (error) {
              const detail =
                error instanceof authority.PublicationConfirmationError
                  ? error.code
                  : error instanceof authority.PublishNotReadyError
                    ? error.reasons.join("; ")
                    : error instanceof authority.StaffAccessError
                      ? "STAFF_REQUIRED"
                      : "publication_unavailable";
              return { product_id: productId, result: null, error: detail };
            }
          }),
        )),
      );
    }
    return jsonResult(
      {
        phase: commands ? "confirm" : "preview",
        items,
        all_or_nothing: false,
        next_action: commands
          ? "Reconcile each receipt separately; retry uncertain operations with the same token."
          : "Approve the exact ready product previews, then pass their tokens as publication_commands with confirm=true.",
      },
      "bulk_publication",
    );
  },
});
