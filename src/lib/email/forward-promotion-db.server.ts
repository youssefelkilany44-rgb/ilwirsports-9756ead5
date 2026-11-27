import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
// SQL contracts of 20261124224300 and 20261124224700. Until generated
// schema catches up, expose only these named operations and unknown JSON.
type Args = {
  omni_marketing_email_preview: { p_users: string[] };
  omni_create_marketing_email_campaign: {
    p_actor: string;
    p_title: string;
    p_body: string;
    p_link: string | null;
    p_audience: unknown;
    p_locale: string;
    p_users: string[];
    p_due: string;
    p_nonce: string;
    p_fingerprint: string;
    p_candidates: string[];
  };
  omni_marketing_email_due_campaigns: { p_limit: number };
  omni_marketing_email_claim_next: { p_id: string };
  omni_marketing_email_validate_lease: {
    p_id: string;
    p_token: string;
    p_user: string;
    p_email: string;
  };
  omni_marketing_email_settle: {
    p_id: string;
    p_token: string;
    p_user: string;
    p_outcome: "accepted" | "suppressed" | "skipped" | "failed" | "ambiguous";
    p_provider_id: string | null;
  };
  omni_cancel_marketing_email_campaign: { p_id: string; p_actor: string; p_version: string };
  omni_wishlist_alert_claim: Record<string, never>;
  omni_wishlist_alert_begin: { p_id: string; p_token: string; p_user: string };
  omni_wishlist_alert_retry: { p_id: string; p_token: string };
  omni_wishlist_alert_settle: {
    p_id: string;
    p_token: string;
    p_outcome: "accepted" | "suppressed" | "ambiguous";
    p_provider_id: string | null;
  };
  omni_wishlist_alert_health: Record<string, never>;
};
type Result = { data: unknown; error: unknown };
type ForwardDb = {
  rpc<K extends keyof Args>(name: K, args: Args[K]): PromiseLike<Result>;
  from(name: "omni_marketing_email_policy"): {
    select(columns: "enabled"): {
      eq(col: "id", value: true): { maybeSingle(): PromiseLike<Result> };
    };
  };
  from(name: "omni_marketing_email_approvals"): {
    select(
      columns: "campaign_id,approved_count,cursor_pos,accepted,skipped,failed,ambiguous,lease_until",
    ): { in(col: "campaign_id", ids: string[]): PromiseLike<Result> };
  };
};
const db = () => supabaseAdmin as unknown as ForwardDb;
export function promotionRpc<K extends keyof Args>(name: K, args: Args[K]) {
  return db().rpc(name, args);
}
export async function readEmailPolicy() {
  const p = await db()
    .from("omni_marketing_email_policy")
    .select("enabled")
    .eq("id", true)
    .maybeSingle();
  if (p.error || !p.data) throw new Error("email_campaign_policy_unavailable");
  return z.object({ enabled: z.boolean() }).parse(p.data).enabled;
}
const count = z.number().int().nonnegative().safe();
const approvalsSchema = z
  .array(
    z.object({
      campaign_id: z.string().uuid(),
      approved_count: count,
      cursor_pos: count,
      accepted: count,
      skipped: count,
      failed: count,
      ambiguous: count,
      lease_until: z.string().nullable(),
    }),
  )
  .max(50);
export async function readEmailApprovalRows(ids: string[]) {
  if (!ids.length) return [];
  const r = await db()
    .from("omni_marketing_email_approvals")
    .select("campaign_id,approved_count,cursor_pos,accepted,skipped,failed,ambiguous,lease_until")
    .in("campaign_id", ids);
  if (r.error) throw new Error("marketing_campaign_receipt_unavailable");
  const rows = approvalsSchema.parse(r.data);
  if (
    new Set(rows.map((x) => x.campaign_id)).size !== rows.length ||
    rows.some(
      (x) =>
        !ids.includes(x.campaign_id) ||
        x.cursor_pos > x.approved_count ||
        x.accepted + x.skipped + x.failed + x.ambiguous + (x.lease_until ? 1 : 0) !== x.cursor_pos,
    )
  )
    throw new Error("marketing_campaign_receipt_invalid");
  return rows;
}
export const emailPreviewSchema = z.object({
  consented_recipients: count,
  frequency_cap_suppressed: count,
  other_suppressed: count,
  eligible_user_ids: z.array(z.string().uuid()).max(500),
});
export const emailQueueReceiptSchema = z.object({
  campaign_id: z.string().uuid(),
  status: z.literal("queued"),
  approved_recipients: count,
  scheduled_for: z.string().datetime({ offset: true }),
  replayed: z.boolean().optional(),
});
export const emailCancelReceiptSchema = z.object({
  state: z.enum([
    "cancelled",
    "not_found",
    "unapproved",
    "queued",
    "sending",
    "sent",
    "failed",
    "completed",
  ]),
  in_flight_outcome_pending: z.boolean().optional(),
});
export const emailSettleReceiptSchema = z.object({
  state: z.literal("recorded"),
  provider_accepted: z.boolean(),
  device_or_inbox_delivered: z.null(),
});
export const emailDueSchema = z
  .array(z.string().uuid())
  .max(3)
  .refine((ids) => new Set(ids).size === ids.length);
