import { z } from "zod";
import { ORDER_STATUSES } from "@/lib/order-transitions";
const statusSchema = z.enum(ORDER_STATUSES);
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00+08:00");
    return (
      !Number.isNaN(d.getTime()) &&
      new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10) === s
    );
  }, "Invalid Malaysia calendar date");

export const merchantOrderQuerySchema = z
  .object({
    status: statusSchema.optional(),
    category: z
      .enum(["all", "store_product", "competition", "mixed", "unclassified", "paid_product", "free_claim", "flex_league", "team_league", "membership", "review"])
      .default("store_product"),
    paymentMode: z.enum(["all", "live", "sandbox", "free", "unknown"]).default("all"),
    action: z.enum(["all", "payment_review", "refund_review", "parcel_review"]).default("all"),
    paymentStatus: z.enum(["pending","succeeded","failed","refunded","pending_review"]).optional(),
    since: z.string().datetime({offset:true}).optional(),
    search: z.string().trim().max(120).default(""),
    fromDate: dateSchema.optional(),
    throughDate: dateSchema.optional(),
    offset: z.number().int().min(0).max(1_000_000).default(0),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .refine((d) => !d.fromDate || !d.throughDate || d.fromDate <= d.throughDate, {
    message: "Start date must not be later than end date.",
  });

export type MerchantOrderQueryInput=z.input<typeof merchantOrderQuerySchema>;
