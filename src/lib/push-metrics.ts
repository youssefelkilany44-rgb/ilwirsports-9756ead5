import { z } from "zod";

const Count = z.number().int().nonnegative();
const Stamp = z.string().nullable();
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
// These leaves cross the server-function serialization boundary. Preserve valid
// nested JSON while refusing values that JSON cannot represent faithfully.
const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);
/** Counts are nullable only for legacy records without signed device evidence. */
export const PushCampaignMetricSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  body: z.string(),
  url: Stamp,
  deep_link_target: JsonValueSchema,
  audience: JsonValueSchema,
  status: z.string(),
  scheduled_at: Stamp,
  sent_at: Stamp,
  created_at: z.string(),
  cancelled_at: Stamp,
  category: Stamp,
  is_test: z.boolean(),
  error: Stamp,
  push_metrics_version: z.number().int(),
  proof_state: z.enum(["verified_receipts", "legacy_ambiguous"]),
  audience_complete: z.boolean(),
  audience_device_count: Count.nullable(),
  audience_recipient_count: Count.nullable(),
  eligible_device_count: Count.nullable(),
  eligible_recipient_count: Count.nullable(),
  provider_started_count: Count.nullable(),
  provider_accepted_count: Count.nullable(),
  permanent_failure_count: Count.nullable(),
  uncertain_count: Count.nullable(),
  received_count: Count.nullable(),
  displayed_count: Count.nullable(),
  // Compatibility fields have explicitly defined units: sent is accepted devices,
  // delivered/opened/clicked are distinct recipients with signed receipts.
  sent_count: Count.nullable(),
  delivered_count: Count.nullable(),
  opened_count: Count.nullable(),
  clicked_count: Count.nullable(),
  failed_count: Count.nullable(),
});
export type PushCampaignMetric = z.infer<typeof PushCampaignMetricSchema>;
export const PushRecipientTotalsSchema = z.object({
  total: Count,
  received: Count.nullable(),
  displayed: Count.nullable(),
  provider_accepted: Count.nullable(),
  failed: Count.nullable(),
  uncertain: Count.nullable(),
  opened: Count.nullable(),
  clicked: Count.nullable(),
});
export const PushCampaignStatsSchema = z.object({
  campaign: PushCampaignMetricSchema,
  historyAggregates: PushRecipientTotalsSchema,
  complete: z.literal(true),
});
export const PushMonitoringSchema = z.object({
  campaigns: z.array(PushCampaignMetricSchema).max(200),
  total_campaigns: Count,
  complete: z.boolean(),
  trend24h: z.array(Count).length(24),
  trend_scope: z.literal("all_verified_campaigns"),
});
export const PushDeliveryPageSchema = z.object({
  rows: z
    .array(
      z.object({
        id: z.string().uuid(),
        user_id: z.string().uuid(),
        recipient_name: z.string(),
        title: z.string(),
        body: z.string(),
        url: Stamp,
        category: Stamp,
        status: z.string(),
        created_at: z.string(),
        metrics_version: z.number().int(),
        received_at: Stamp,
        displayed_at: Stamp,
        opened_at: Stamp,
        clicked_at: Stamp,
      }),
    )
    .max(500),
  totals: PushRecipientTotalsSchema,
  matched: Count,
  next_cursor: z.string().uuid().nullable(),
  complete: z.boolean(),
  metrics_version: z.number().int(),
});

/** Empty and unknown denominators must not become a reported 0% conversion. */
export function pushReceiptRate(
  numerator: number | null,
  denominator: number | null,
): number | null {
  return numerator === null || denominator === null || denominator <= 0
    ? null
    : numerator / denominator;
}

export function pushMetricsCsv(rows: readonly PushCampaignMetric[]): string {
  const escape = (value: unknown) => {
    if (value == null) return "";
    // Spreadsheet exports must not evaluate campaign titles as formulas.
    const raw = String(value);
    const text = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const keys = [
    "id",
    "title",
    "category",
    "status",
    "scheduled_at",
    "sent_at",
    "created_at",
    "proof_state",
    "audience_complete",
    "audience_device_count",
    "audience_recipient_count",
    "provider_started_count",
    "provider_accepted_count",
    "received_count",
    "displayed_count",
    "opened_count",
    "clicked_count",
    "permanent_failure_count",
    "uncertain_count",
  ] as const;
  return [
    [...keys, "clicks_per_received_recipient_pct"].join(","),
    ...rows.map((row) => {
      const rate = pushReceiptRate(row.clicked_count, row.received_count);
      return [...keys.map((key) => row[key]), rate === null ? null : Math.round(rate * 10000) / 100]
        .map(escape)
        .join(",");
    }),
  ].join("\n");
}
