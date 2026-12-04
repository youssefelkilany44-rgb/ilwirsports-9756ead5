import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {getFreeClaimSummary} from "@/lib/store/free-claim-report.functions";
export function FreeClaimSummary(){
 const read=useServerFn(getFreeClaimSummary);
 const q=useQuery({queryKey:["free-claim-summary"],queryFn:()=>read(),throwOnError:false});
 if(q.isLoading)return <p>Reading committed claim records…</p>;
 if(q.isError||!q.data)return <p role="alert">Claim report unavailable. <button onClick={()=>void q.refetch()}>Retry</button></p>;
 const d=q.data;
 const tiles=[["Verified claims",d.verified_free_claims],["Verified free orders",d.verified_free_orders],["Accepted order records",d.accepted_claim_orders],["Delivered records",d.delivered_order_records],["Active entitlements",d.active_entitlements],["Revoked entitlements",d.revoked_entitlements],["Allowed download attempts",d.allowed_download_attempts],["Denied download attempts",d.denied_download_attempts],["Account holders",d.distinct_account_holders],["Guest identity hashes",d.distinct_guest_hashes],["Review records",d.review_claim_records]];
 return <section className="border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Free claim ledger · all time</h2><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{tiles.map(([label,n])=><div key={label} className="border rounded p-2"><p className="text-xs">{label}</p><strong>{n}</strong></div>)}</div><p className="text-xs text-muted-foreground">No paid revenue. Account and guest identities are separate, not a deduplicated people count. Allowed download attempts do not prove file delivery. This ledger summary is independent of the current order filters.</p></section>;
}
