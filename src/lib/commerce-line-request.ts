import { z } from "zod";

export const CommerceLineRequestSchema = z.object({
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(100),
  customization: z.object({
    config_revision: z.string().uuid(),
    values: z.record(z.string(), z.string().max(80)).refine((values) => Object.keys(values).length <= 8),
  }).strict().optional(),
}).strict();

export type CommerceLineRequest = z.infer<typeof CommerceLineRequestSchema>;

export function cartRowsToQuoteItems(rows: Array<{
  variant_id?: string;
  product_variants?: { id?: string } | null;
  quantity: number;
  customer_input_snapshot?: unknown;
}>): CommerceLineRequest[] {
  return rows.map((row) => {
    const snapshot = row.customer_input_snapshot as Record<string, unknown> | null | undefined;
    return {
      variant_id: row.variant_id ?? row.product_variants?.id ?? "",
      quantity: row.quantity,
      ...(snapshot != null ? { customization: {
        config_revision: snapshot.config_revision as string,
        values: snapshot.values as Record<string, string>,
      } } : {}),
    };
  });
}
