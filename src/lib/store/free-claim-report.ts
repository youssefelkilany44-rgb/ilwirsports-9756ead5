import {z} from "zod";
const count=z.number().int().nonnegative().safe();
export const freeClaimSummarySchema=z.object({
 committed_claim_records:count,verified_free_claims:count,verified_free_orders:count,review_claim_records:count,
 distinct_account_holders:count,distinct_guest_hashes:count,accepted_claim_orders:count,delivered_order_records:count,
 active_entitlements:count,revoked_entitlements:count,allowed_download_attempts:count,denied_download_attempts:count
}).strict().superRefine((r,ctx)=>{if(r.verified_free_claims+r.review_claim_records!==r.committed_claim_records||r.verified_free_orders>r.verified_free_claims||r.accepted_claim_orders>r.verified_free_orders||r.delivered_order_records>r.accepted_claim_orders||r.distinct_account_holders+r.distinct_guest_hashes>r.verified_free_claims)ctx.addIssue({code:"custom",message:"Inconsistent free claim aggregate"});});
export type FreeClaimSummary=z.infer<typeof freeClaimSummarySchema>;
