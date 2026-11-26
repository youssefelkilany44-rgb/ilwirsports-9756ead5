import { z } from "zod";

export const STOCK_LOCATION_MAX_VERSION = 9223372036854775807n;
export const stockLocationUuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/,
    "Use a canonical lowercase UUID.",
  );
export const stockLocationCodeSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9_-]{0,31}(?![\s\S])/,
    "Use 1–32 lowercase ASCII letters, digits, underscores or hyphens; start with a letter or digit.",
  );
const boundaryWhitespace =
  /^[\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]|[\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]$/u;
export const stockLocationNameSchema = z.string().refine((value) => {
  const points = Array.from(value);
  return (
    points.length >= 1 &&
    points.length <= 120 &&
    !boundaryWhitespace.test(value) &&
    points.every((point) => {
      const code = point.codePointAt(0) ?? 0;
      // Reject controls at every position, including whitespace at the boundaries.
      return (
        code > 0x1f &&
        (code < 0x7f || code > 0x9f) &&
        code !== 0x2028 &&
        code !== 0x2029 &&
        (code < 0xd800 || code > 0xdfff)
      );
    })
  );
}, "Use 1–120 Unicode characters without controls or leading/trailing whitespace.");
const versionPattern = /^[1-9][0-9]{0,18}(?![\s\S])/;
export const stockLocationVersionSchema = z
  .string()
  .regex(versionPattern)
  .refine(
    (value) => versionPattern.test(value) && BigInt(value) <= STOCK_LOCATION_MAX_VERSION,
    "Use a positive canonical bigint version.",
  );
const timestampSchema = z
  .string()
  .datetime({ offset: true })
  .refine(
    (value) => /(?:Z|\+00:00)$/.test(value),
    "Use the exact UTC timestamp returned by the directory.",
  );
const operationKeySchema = z.string().regex(/^[0-9a-f]{64}(?![\s\S])/);
const confirmationTokenSchema = z.string().min(1).max(512);

export const stockLocationSchema = z
  .object({
    id: stockLocationUuidSchema,
    code: stockLocationCodeSchema,
    name: stockLocationNameSchema,
    is_active: z.boolean(),
    version: stockLocationVersionSchema,
    created_at: timestampSchema,
    updated_at: timestampSchema,
  })
  .strict();
export type StockLocation = z.infer<typeof stockLocationSchema>;

export const stockLocationPreviewRequestSchema = z.discriminatedUnion("operation", [
  z
    .object({
      operation: z.literal("create"),
      code: stockLocationCodeSchema,
      name: stockLocationNameSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal("edit"),
      location_id: stockLocationUuidSchema,
      name: stockLocationNameSchema,
    })
    .strict(),
  z.object({ operation: z.literal("deactivate"), location_id: stockLocationUuidSchema }).strict(),
  z.object({ operation: z.literal("reactivate"), location_id: stockLocationUuidSchema }).strict(),
]);
export const stockLocationMutationRequestSchema = z
  .discriminatedUnion("operation", [
    z
      .object({
        operation: z.literal("create"),
        code: stockLocationCodeSchema,
        name: stockLocationNameSchema,
        expected: z.null(),
      })
      .strict(),
    z
      .object({
        operation: z.literal("edit"),
        location_id: stockLocationUuidSchema,
        name: stockLocationNameSchema,
        expected: stockLocationSchema,
      })
      .strict(),
    z
      .object({
        operation: z.literal("deactivate"),
        location_id: stockLocationUuidSchema,
        expected: stockLocationSchema,
      })
      .strict(),
    z
      .object({
        operation: z.literal("reactivate"),
        location_id: stockLocationUuidSchema,
        expected: stockLocationSchema,
      })
      .strict(),
  ])
  .superRefine((request, context) => {
    if (request.operation !== "create" && request.expected.id !== request.location_id) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The snapshot must belong to the requested location.",
      });
    }
  });
export type StockLocationMutationRequest = z.infer<typeof stockLocationMutationRequestSchema>;

export const stockLocationManageInputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("preview"), request: stockLocationPreviewRequestSchema }).strict(),
  z
    .object({
      mode: z.literal("confirm"),
      request: stockLocationMutationRequestSchema,
      confirmation_token: confirmationTokenSchema,
    })
    .strict(),
]);
// The SDK accepts a raw field shape and may strip unknown outer keys. The
// handler and service still parse the strict, mode-specific contract above.
export const stockLocationManageFields = {
  mode: z.enum(["preview", "confirm"]),
  request: z.union([stockLocationPreviewRequestSchema, stockLocationMutationRequestSchema]),
  confirmation_token: confirmationTokenSchema.optional(),
};
export type StockLocationManageInput = z.infer<typeof stockLocationManageInputSchema>;

export const stockLocationListInputSchema = z
  .object({
    include_inactive: z.boolean().default(false),
    cursor: stockLocationUuidSchema.optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type StockLocationListInput = z.infer<typeof stockLocationListInputSchema>;
export const stockLocationListResultSchema = z
  .object({
    schema_version: z.literal(1),
    coverage: z.literal("location_directory_only"),
    items: z.array(stockLocationSchema).max(100),
    next_cursor: stockLocationUuidSchema.nullable(),
    complete: z.boolean(),
  })
  .strict()
  .superRefine((result, context) => {
    if (
      (result.complete && result.next_cursor !== null) ||
      (!result.complete &&
        (result.items.length === 0 || result.next_cursor !== result.items.at(-1)?.id))
    ) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid directory continuation." });
    }
    if (
      result.items.some((item, index) => {
        const previous = result.items[index - 1];
        return previous !== undefined && previous.id >= item.id;
      }) ||
      new Set(result.items.map((item) => item.code)).size !== result.items.length
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Directory identities must be unique and ordered.",
      });
    }
  });
export type StockLocationListResult = z.infer<typeof stockLocationListResultSchema>;
export const stockLocationSnapshotResultSchema = z
  .object({
    schema_version: z.literal(1),
    location: stockLocationSchema.nullable(),
  })
  .strict();

export const stockLocationOperationReceiptSchema = z
  .object({
    receipt_id: stockLocationUuidSchema,
    actor_id: stockLocationUuidSchema,
    operation_key: operationKeySchema,
    location_id: stockLocationUuidSchema,
    request: stockLocationMutationRequestSchema,
    before: stockLocationSchema.nullable(),
    after: stockLocationSchema,
    recorded_at: timestampSchema,
  })
  .strict();
export const stockLocationConfirmResultSchema = z
  .object({
    schema_version: z.literal(1),
    changed: z.boolean(),
    already_applied: z.boolean(),
    receipt: stockLocationOperationReceiptSchema,
  })
  .strict()
  .refine((result) => result.changed !== result.already_applied, "Invalid operation/replay flags.");
export type StockLocationConfirmResult = z.infer<typeof stockLocationConfirmResultSchema>;
export type StockLocationOperationReceipt = z.infer<typeof stockLocationOperationReceiptSchema>;
export const stockLocationManageResultSchema = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("preview"),
      request: stockLocationMutationRequestSchema,
      confirmation_token: confirmationTokenSchema,
    })
    .strict(),
  z.object({ mode: z.literal("confirmed"), result: stockLocationConfirmResultSchema }).strict(),
]);
export type StockLocationManageResult = z.infer<typeof stockLocationManageResultSchema>;

export const stockLocationErrorCodeSchema = z.enum([
  "forbidden",
  "role_check_failed",
  "invalid_input",
  "not_found",
  "conflict",
  "confirmation_stale",
  "idempotency_conflict",
  "backend_unavailable",
]);
export type StockLocationErrorCode = z.infer<typeof stockLocationErrorCodeSchema>;
export const stockLocationRefusalSchema = z
  .object({
    mode: z.literal("refused"),
    attempt_outcome: z.literal("not_applied"),
    error: z
      .object({ code: stockLocationErrorCodeSchema, message: z.string().min(1).max(1000) })
      .strict(),
  })
  .strict();
export type StockLocationRefusal = z.infer<typeof stockLocationRefusalSchema>;
// Function transport only. The SQL/service/MCP successful result remains the
// two-mode contract above; custom Error properties are not the UI protocol.
export const stockLocationManageFunctionResultSchema = z.union([
  stockLocationManageResultSchema,
  stockLocationRefusalSchema,
]);
export type StockLocationManageFunctionResult = z.infer<
  typeof stockLocationManageFunctionResultSchema
>;
