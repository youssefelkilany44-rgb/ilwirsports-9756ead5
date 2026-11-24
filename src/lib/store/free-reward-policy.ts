import {z} from "zod";
const uuid=z.string().uuid();
export const freeRewardPolicySchema=z.object({
 enabled:z.boolean(),percent:z.union([z.literal(5),z.literal(10)]),expiry_days:z.number().int().min(1).max(90),
 currency:z.string().regex(/^[A-Z]{3}$/),min_margin_bps:z.number().int().min(0).max(10000),
 targets:z.array(z.object({variant_id:uuid,unit_cost_cents:z.number().int().min(0).max(999999999)}).strict()).max(50),
 cost_evidence:z.string().trim().max(250)
}).strict();
export const freeRewardRecordSchema=freeRewardPolicySchema.extend({source_product_id:uuid,revision:uuid,updated_by:uuid,updated_at:z.string()});
export const freeRewardReadSchema=z.object({source_product_id:uuid}).strict();
export const freeRewardCommandSchema=freeRewardReadSchema.extend({policy:freeRewardPolicySchema,expected_revision:uuid.nullable().optional(),confirm_token:z.string().min(1).max(512).optional(),approval:z.literal("APPROVE REWARD COSTS").optional()}).strict();
export const freeRewardPolicyResultSchema=z.discriminatedUnion("state",[
 z.object({state:z.literal("preview"),current:freeRewardRecordSchema.nullable(),proposed:freeRewardPolicySchema,expected_revision:uuid.nullable(),confirm_token:z.string(),warning:z.string()}),
 z.object({state:z.literal("confirmed"),audit_id:uuid,policy:freeRewardRecordSchema,replayed:z.boolean(),read_back:z.enum(["verified","superseded","unavailable"])})
]);
export type FreeRewardPolicy=z.infer<typeof freeRewardPolicySchema>;
export type FreeRewardPolicyResult=z.infer<typeof freeRewardPolicyResultSchema>;
export function freeRewardPolicyBlockers(policy:FreeRewardPolicy):string[]{
 const out:string[]=[];
 if(new Set(policy.targets.map(t=>t.variant_id.toLowerCase())).size!==policy.targets.length)out.push("Target variants must be unique.");
 if(policy.enabled&&(!policy.targets.length||policy.min_margin_bps<=0||policy.cost_evidence.trim().length<8))out.push("Enabling requires approved costs, target variants and a positive retained margin floor.");
 return out;
}
