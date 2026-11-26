import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  auditPageFilter,
  decodeAuditPageCursor,
  encodeAuditPageCursor,
  validTimestamp,
} from "../mcp/tools/_audit-page-cursor";

// These are known operational filters from the existing Store Audit UI and
// product receipt authority. Do not expose arbitrary entity/action strings.
export const operationalAuditActions = [
  "deploy",
  "rollback",
  "insert",
  "update",
  "delete",
  "scheduled_publish",
  "scheduled_publish_failed",
  "order_pricing_refused",
  "order_status_change",
  "draft_restored",
  "product_published",
  "store.product_publish",
  "store.product_content_publish",
] as const;
export const operationalAuditEntities = [
  "order",
  "product",
  "products",
  "product_variants",
  "product_images",
  "store_collections",
  "store_homepage_sections",
  "store_versions",
  "store_deployment",
  "discount_codes",
  "product_xp_rules",
  "cron",
] as const;

const timestamp = z.string().refine(validTimestamp);
const actionSchema = z.enum(operationalAuditActions);
const entitySchema = z.enum(operationalAuditEntities);
const eventSchema = z
  .object({
    id: z.string().uuid(),
    created_at: timestamp,
    action: actionSchema,
    entity: entitySchema,
  })
  .strict();

export const operationalAuditInput = z
  .object({
    from: timestamp,
    to: timestamp,
    action: actionSchema.optional(),
    entity: entitySchema.optional(),
    limit: z.number().int().min(1).max(100).default(25),
    before: z.string().min(12).max(256).optional(),
  })
  .strict();

export const operationalAuditPage = z
  .object({
    source: z.literal("store_audit_log"),
    scope: z.literal("selected_store_operations_metadata"),
    complete_audit_log: z.literal(false),
    from: timestamp,
    to: timestamp,
    action: actionSchema.nullable(),
    entity: entitySchema.nullable(),
    effective_limit: z.number().int().min(1).max(100),
    events: z.array(eventSchema).max(100),
    count: z.number().int().min(0).max(100),
    has_more: z.boolean(),
    next_before: z.string().nullable(),
    note: z.string(),
  })
  .strict();

type AuditInput = z.infer<typeof operationalAuditInput>;
const MAX_RANGE_MICROS = 31n * 24n * 60n * 60n * 1000000n;

// Preserve the PostgreSQL microseconds that JavaScript Date alone truncates.
function micros(value: string): bigint {
  const tail = (value.match(/\.(\d{1,6})(?:Z|[+-]\d{2}:\d{2})$/)?.[1] ?? "").padEnd(6, "0");
  return BigInt(Date.parse(value)) * 1000n + BigInt(tail.slice(3));
}

export function validateOperationalAuditWindow(options: AuditInput): boolean {
  const { from, to, before } = options;
  const start = micros(from);
  const end = micros(to);
  if (end < start || end - start > MAX_RANGE_MICROS) return false;
  if (before !== undefined) {
    const cursor = decodeAuditPageCursor(before);
    if (!cursor) return false;
    const at = micros(cursor.at);
    if (at < start || at > end) return false;
  }
  return true;
}

/** Same persisted audit authority as the merchant UI, with a stricter MCP
 * projection. No actor, target identity, raw snapshots or arbitrary text is
 * even requested from PostgREST. The caller must have verified admin access.
 */
export async function readOperationalAuditPage(
  admin: Pick<SupabaseClient, "from">,
  input: unknown,
): Promise<z.infer<typeof operationalAuditPage>> {
  const options = operationalAuditInput.parse(input);
  if (!validateOperationalAuditWindow(options)) throw new Error("Invalid audit window");
  const allowedActions = options.action ? [options.action] : [...operationalAuditActions];
  const allowedEntities = options.entity ? [options.entity] : [...operationalAuditEntities];
  const cursor = options.before ? decodeAuditPageCursor(options.before) : null;
  let query = admin
    .from("store_audit_log")
    .select("id,created_at,action,entity", { count: "exact" })
    .in("action", allowedActions)
    .in("entity", allowedEntities)
    .gte("created_at", options.from)
    .lte("created_at", options.to)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(options.limit);
  if (cursor) query = query.or(auditPageFilter(cursor));
  const { data, error, count } = await query;
  if (error !== null) throw new Error("Audit read unavailable");
  const events = eventSchema.array().max(options.limit).parse(data);
  if (
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    events.length !== Math.min(options.limit, count) ||
    (events.length === 0 && count !== 0)
  ) {
    throw new Error("Audit count unavailable");
  }

  let previous = cursor ? { at: micros(cursor.at), id: cursor.id } : null;
  const seen = new Set<string>();
  const start = micros(options.from);
  const end = micros(options.to);
  for (const event of events) {
    const at = micros(event.created_at);
    const id = event.id.toLowerCase();
    if (
      !allowedActions.includes(event.action) ||
      !allowedEntities.includes(event.entity) ||
      at < start ||
      at > end ||
      seen.has(id) ||
      (previous && (at > previous.at || (at === previous.at && id >= previous.id)))
    ) {
      throw new Error("Audit row scope or ordering mismatch");
    }
    seen.add(id);
    previous = { at, id };
  }
  const hasMore = count > events.length;
  return operationalAuditPage.parse({
    source: "store_audit_log",
    scope: "selected_store_operations_metadata",
    complete_audit_log: false,
    from: options.from,
    to: options.to,
    action: options.action ?? null,
    entity: options.entity ?? null,
    effective_limit: options.limit,
    events,
    count: events.length,
    has_more: hasMore,
    next_before: hasMore ? encodeAuditPageCursor(events[events.length - 1]) : null,
    note: "Selected persisted operational metadata only. Continue using the same date and action/entity filters. Raw snapshots, actor and target identities are omitted; an empty page is not proof of no store activity.",
  });
}
