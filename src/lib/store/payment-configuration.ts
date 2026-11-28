import { z } from "zod";
import { PAYMENT_DOMAINS,PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
// Temporary incident freeze; only a separately reviewed full release may remove it.
export const PAYMENT_SETTINGS_INCIDENT_FREEZE: boolean = true;
const mode=z.enum(["sandbox","live"]);
export const paymentChange=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("mode"),target:mode}).strict(),
 z.object({kind:z.literal("rail"),rail:z.enum(PAYMENT_RAILS),enabled:z.boolean()}).strict(),
 z.object({kind:z.literal("domain"),domain:z.enum(PAYMENT_DOMAINS),rail:z.enum(PAYMENT_RAILS),enabled:z.boolean()}).strict(),
]);
export type PaymentChange=z.infer<typeof paymentChange>;
export const revisionSchema=z.string().regex(/^[a-f0-9]{32}$/);
export const configCommand=z.object({change:paymentChange,revision:revisionSchema.optional(),
 confirm_token:z.string().max(512).optional(),confirm_phrase:z.string().max(60).optional()}).strict();
export type PaymentConfigCommand=z.infer<typeof configCommand>;
const flags=z.object({hitpay:z.boolean(),whatsapp:z.boolean(),duitnow:z.boolean()});
const health=z.object({configured:z.boolean(),source:z.enum(["vault","env"]).nullable()});
export const paymentConfigView=z.object({
 control_plane_version:z.literal("vault-control-v1").optional(),accepting_new_payments:z.boolean().optional(),
 revision:revisionSchema,mode,mode_source:z.enum(["settings","env"]),
 sandbox:health,live:health,enabled:flags,configured:flags.optional(),ready:flags,accepting_domains:z.array(z.enum(PAYMENT_DOMAINS)).optional(),domain_rules:z.record(flags),effective_domain_rails:z.record(flags),
 webhook:z.object({diagnostics_available:z.boolean(),configured_url_matches:z.boolean(),recent_valid:z.number().int().nonnegative(),
 recent_invalid:z.number().int().nonnegative(),live_order_deliveries:z.number().int().nonnegative(),
 scope:z.literal("recent_100_local_deliveries_not_provider_proof")}),
 live_probe:z.enum(["not_run","passed","failed"]),
});
export const paymentConfigResult=z.discriminatedUnion("state",[
 z.object({state:z.literal("preview"),revision:revisionSchema,confirm_token:z.string(),change:paymentChange,
  checks:paymentConfigView,blockers:z.array(z.string())}),
 z.object({state:z.literal("confirmed"),receipt_id:z.string().uuid(),revision:revisionSchema,replayed:z.boolean(),
  read_back:z.enum(["verified","superseded","unavailable"])}),
]);
export const paymentHistoryInput=z.object({limit:z.number().int().min(1).max(100).default(30)}).strict();
export const paymentHistoryResult=z.object({items:z.array(z.object({id:z.string().uuid(),at:z.string(),
 action:z.string(),change:paymentChange.nullable(),restore_change:paymentChange.nullable(),before_revision:revisionSchema.nullable(),after_revision:revisionSchema.nullable()})),truncated:z.boolean()});
export type PaymentConfigView=z.infer<typeof paymentConfigView>;
export type PaymentConfigResult=z.infer<typeof paymentConfigResult>;
