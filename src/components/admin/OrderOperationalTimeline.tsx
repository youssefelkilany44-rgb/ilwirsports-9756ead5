import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getOrderOperationalTimeline } from "@/lib/store/order-operational-timeline.functions";
import { Button } from "@/components/ui/button";
export function OrderOperationalTimeline({orderId}:{orderId:string}){
 const load=useServerFn(getOrderOperationalTimeline);
 const query=useQuery({queryKey:["order-operational-timeline",orderId],queryFn:()=>load({data:{order_id:orderId,limit:50}}),staleTime:0});
 return <section className="rounded-xl border border-border bg-card p-4 space-y-3">
 <div className="flex justify-between flex-wrap gap-2 items-center"><h3 className="font-semibold">Order operational timeline</h3><Button variant="outline" size="sm" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh</Button></div>
 {query.isPending?<p>Loading recorded states...</p>:query.isError?<p role="alert">Operational records unavailable. Do not infer payment or fulfillment from missing data.</p>:<>
 <p className="text-sm">Recorded environment: <strong>{query.data.payment_mode.toUpperCase()}</strong>. Order state: {query.data.order_state}.</p>
 <div className="grid gap-3 sm:grid-cols-2">
 <div><h4 className="text-sm font-medium">Payment attempts</h4>{query.data.payment_states.length?query.data.payment_states.map(p=><p key={p.id} className="text-xs">{p.provider}: {p.state} — {p.currency} {(p.amount_cents/100).toFixed(2)}{p.manual_evidence_present?" (evidence on file, not approval)":""}</p>):<p className="text-xs">No payment record.</p>}</div>
 <div><h4 className="text-sm font-medium">Refund requests</h4>{query.data.refund_states.length?query.data.refund_states.map(r=><p key={r.id} className="text-xs">{r.state}: {r.amount_cents} minor units · {r.settled_at?"settled":"not settled"}{r.restock_requested?" · restock requested":""}</p>):<p className="text-xs">No refund record.</p>}</div>
 </div>
 <p className="text-xs text-muted-foreground">Fulfillment: recorded {query.data.fulfillment.recorded_order_state}; {query.data.fulfillment.tracking_present?"tracking recorded":"no tracking"}. Carrier delivery not independently verified here.</p>
 <ol className="divide-y divide-border">{query.data.events.map(e=><li key={e.source+":"+e.id} className="py-2 flex flex-wrap justify-between gap-1 text-sm"><span>{e.source}: {e.state}</span><span className="text-xs text-muted-foreground">{new Date(e.at).toLocaleString("en-MY")}</span></li>)}</ol>
 {query.data.truncated&&<p className="text-xs">Only the latest 50 operational entries are shown.</p>}
 <p className="text-xs text-muted-foreground">Current records and recorded order transitions; not a complete historical event stream.</p>
 </>}
 </section>;
}
