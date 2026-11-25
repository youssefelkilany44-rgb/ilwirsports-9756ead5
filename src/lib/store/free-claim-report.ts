import {z} from "zod";
const count=z.number().int().nonnegative();
export const freeClaimSummarySchema=z.object({
 committed_claim_records:count,verified_free_claims:count,verified_free_orders:count,review_claim_records:count,
 distinct_account_holders:count,distinct_guest_hashes:count,accepted_claim_orders:count,delivered_order_records:count,
 active_entitlements:count,revoked_entitlements:count,allowed_download_attempts:count,denied_download_attempts:count
});
export type FreeClaimSummary=z.infer<typeof freeClaimSummarySchema>;
