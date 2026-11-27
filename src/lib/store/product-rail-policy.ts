import {z} from "zod";
import {safeEmergencyRailRemoval} from "./payment-authority";
import {PAYMENT_RAILS,type PaymentRail,type PaymentDomain,type PaymentDomainRules} from "@/lib/hitpay-settings.types";
export const railFlagsSchema=z.object({hitpay:z.boolean(),whatsapp:z.boolean(),duitnow:z.boolean()}).strict();
export type RailFlags=z.infer<typeof railFlagsSchema>;
export const productRailViewSchema=z.object({
 product_id:z.string().uuid(),revision:z.string().regex(/^[a-f0-9]{32}$/),configuration_revision:z.string().regex(/^[a-f0-9]{32}$/),
 paid:z.boolean(),active:z.boolean(),boost:z.boolean(),saved:railFlagsSchema,
 mode:z.enum(["sandbox","live"]).optional(),
 rails:z.array(z.object({rail:z.enum(PAYMENT_RAILS),saved:z.boolean(),global_enabled:z.boolean(),provider_configured:z.boolean(),
 domain_allowed:z.boolean(),effective:z.boolean(),configuration_effective:z.boolean().optional(),reason:z.enum(["available","free_claim","global_disabled","provider_not_configured","domain_restricted","product_disabled","acceptance_paused"])}))
});
export type ProductRailView=z.infer<typeof productRailViewSchema>;
export const productRailReadSchema=z.object({product_id:z.string().uuid()}).strict();
export const productRailCommandSchema=z.object({
 product_id:z.string().uuid(),payment_rails:railFlagsSchema,
 revision:z.string().regex(/^[a-f0-9]{32}$/).optional(),configuration_revision:z.string().regex(/^[a-f0-9]{32}$/).optional(),
 confirm_token:z.string().max(512).optional()
}).strict();
export type ProductRailCommand=z.input<typeof productRailCommandSchema>;
export const productRailResultSchema=z.discriminatedUnion("state",[
 z.object({state:z.literal("preview"),current:productRailViewSchema,proposed:productRailViewSchema,blockers:z.array(z.string()),confirm_token:z.string()}),
 z.object({state:z.literal("confirmed"),audit_id:z.string().uuid(),replayed:z.boolean(),read_back:z.enum(["verified","superseded","unavailable"])})
]);
export type ProductRailResult=z.infer<typeof productRailResultSchema>;
/** The same explicit intersection is used for checkout and staff diagnostics. */
export function paymentRailAllowed(global:boolean,configured:boolean,domain:boolean,product=true){return global&&configured&&domain&&product;}
export function productRailDiagnostics(args:{paid:boolean;boost:boolean;saved:RailFlags;enabled:RailFlags;configured:RailFlags;domainRules:PaymentDomainRules;acceptancePaused?:boolean}):ProductRailView["rails"]{
 return PAYMENT_RAILS.map(rail=>{
  const saved=args.saved[rail],global_enabled=args.enabled[rail],provider_configured=args.configured[rail];
  // A paid boost is still part of the store cart, but its locked boost policy narrows store policy.
  const domain_allowed=args.domainRules.store[rail]&&(!args.boost||(rail==="hitpay"&&args.domainRules.boosts.hitpay));
  const effective=args.paid&&paymentRailAllowed(global_enabled,provider_configured,domain_allowed,saved);
  const reason=!args.paid?"free_claim":!global_enabled?"global_disabled":!provider_configured?"provider_not_configured":!domain_allowed?"domain_restricted":!saved?"product_disabled":"available";
  return args.acceptancePaused ? {rail,saved,global_enabled,provider_configured,domain_allowed,configuration_effective:effective,effective:false,reason:effective?"acceptance_paused":reason} : {rail,saved,global_enabled,provider_configured,domain_allowed,effective,reason};
 });
}
export function productRailBlockers(view:ProductRailView,current?:ProductRailView):string[]{
 const blockers:string[]=[];
 if(view.boost&&(!view.saved.hitpay||view.saved.whatsapp||view.saved.duitnow))blockers.push("Boost XP permits HitPay only.");
 if(view.active&&view.paid&&!view.rails.some(r=>r.configuration_effective??r.effective)&&!safeEmergencyRailRemoval(current,view))blockers.push("An active paid product requires a usable payment rail. Change global readiness or select another eligible rail.");
 return blockers;
}

/** Allowlisted, user-actionable errors. Never expose raw database or provider details. */
export class ProductRailError extends Error {
 constructor(readonly code: string, message: string) { super(message); this.name="ProductRailError"; }
}
export function productRailFailure(error: unknown): {code:string;message:string} {
 if (error instanceof ProductRailError) return {code:error.code,message:error.message};
 return {code:"product_rails_update_failed",message:"Product rail confirmation refused; preview again and reconcile any prior audit receipt."};
}
export const bulkProductRailInput = z.discriminatedUnion("phase", [
 z.object({phase:z.literal("preview"),product_ids:z.array(z.string().uuid()).min(1).max(10),payment_rails:railFlagsSchema}).strict(),
 z.object({phase:z.literal("confirm"),commands:z.array(productRailCommandSchema.extend({confirm_token:z.string().min(1).max(512),revision:z.string().regex(/^[a-f0-9]{32}$/),configuration_revision:z.string().regex(/^[a-f0-9]{32}$/)})).min(1).max(10)}).strict()
]);
export const bulkProductRailResult = z.object({phase:z.enum(["preview","confirm"]),items:z.array(z.object({product_id:z.string().uuid(),result:productRailResultSchema.nullable(),error:z.string().nullable()}))});
export type BulkProductRailInput=z.input<typeof bulkProductRailInput>;
export type BulkProductRailResult=z.infer<typeof bulkProductRailResult>;
