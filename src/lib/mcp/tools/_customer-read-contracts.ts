import { z } from "zod";
import { errorResult, jsonResult } from "./_admin";

export const customerOrder = z
  .object({
    id: z.string(),
    status: z.string(),
    total_cents: z.number().int(),
    currency: z.string(),
    created_at: z.string(),
    tracking_number: z.string().nullable(),
  })
  .strict();
export const customerBoost = z
  .object({
    id: z.string(),
    multiplier: z.number(),
    source: z.string(),
    expires_at: z.string(),
    order_id: z.string().nullable(),
  })
  .strict();
export const customerBoostWithCreated = customerBoost.extend({ created_at: z.string() });
export const contactField = z
  .object({ value: z.string().nullable(), present: z.boolean() })
  .strict();
export const notification = z
  .object({
    id: z.string(),
    type: z.string(),
    title: z.string(),
    body: z.string().nullable(),
    link: z.string().nullable(),
    read_at: z.string().nullable(),
    created_at: z.string(),
    deep_link: z.string(),
  })
  .strict();
export const notificationGroup = z
  .object({
    count: z.number().int().nonnegative(),
    items: z.array(notification).max(5),
    mark_read_hint: z.string(),
  })
  .strict();

// Validate the actual structured success payload, not an invented fallback.
// No raw database error or schema issue value is returned to the caller.
export function checkedCustomerResult<T extends z.ZodRawShape>(shape: T, payload: unknown) {
  const parsed = z.object(shape).strict().safeParse(payload);
  if (!parsed.success)
    return errorResult("Could not verify the response contract.", "backend_contract_error");
  return jsonResult(parsed.data);
}
