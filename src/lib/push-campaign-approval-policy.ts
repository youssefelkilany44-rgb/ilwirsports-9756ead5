import { z } from "zod";

export const pushApprovalInput = z.object({
  id: z.string().uuid(),
  scheduled_at: z.string().datetime({ offset: true }).nullable().optional(),
  confirm_token: z.string().min(1).max(512).optional(),
}).strict();
export type PushApprovalInput = z.infer<typeof pushApprovalInput>;
export const pushApprovalPayload = z.object({
  title: z.string().min(1).max(80).refine(value => value.trim().length > 0 && !/[\r\n]/.test(value)),
  body: z.string().min(1).max(240).refine(value => value.trim().length > 0),
  url: z.string().max(500).nullable(),
  icon_url: z.string().max(2000).nullable(),
  image_url: z.string().max(2000).nullable(),
  audience: z.record(z.string(), z.union([z.string(), z.boolean(), z.number(), z.null(), z.array(z.string())])),
  category: z.string().min(1).max(50),
  deep_link_target: z.union([z.object({ type: z.string().min(1).max(60), id: z.string().max(500).nullable().optional() }).strict(), z.string().max(500), z.null()]),
  is_test: z.boolean(),
  created_by: z.string().uuid().nullable(),
  scheduled_at: z.string().datetime({ offset: true }).nullable(),
}).strict();
export const pushApprovalSnapshot = z.object({
  campaign_id: z.string().uuid(),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  payload: pushApprovalPayload,
  candidate_recipients: z.number().int().min(0).max(5000),
  eligible_recipients: z.number().int().min(0).max(5000),
  excluded_recipients: z.number().int().min(0).max(5000),
  approved_users: z.array(z.string().uuid()).max(5000),
  policy_enabled: z.boolean(),
}).strict().superRefine((value, context) => {
  if (value.eligible_recipients !== value.approved_users.length
    || value.candidate_recipients !== value.eligible_recipients + value.excluded_recipients
    || new Set(value.approved_users).size !== value.approved_users.length
    || value.approved_users.some((id, index) => index > 0 && id <= value.approved_users[index - 1])) {
    context.addIssue({ code: "custom", message: "Push audience snapshot is inconsistent." });
  }
});
export const pushApprovalReceipt = z.object({
  campaign_id: z.string().uuid(),
  campaign_status: z.enum(["draft", "queued", "scheduled", "sending", "sent", "completed", "done", "cancelled", "failed"]),
  approved_recipients: z.number().int().min(1).max(5000),
  scheduled_at: z.string().datetime({ offset: true }).nullable(),
  approval_fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  confirmed_at: z.string().datetime({ offset: true }),
  replayed: z.boolean(),
}).strict();
export function sameApprovalSchedule(left: string | null, right: string | null) {
  return left === null || right === null ? left === right : Date.parse(left) === Date.parse(right);
}
