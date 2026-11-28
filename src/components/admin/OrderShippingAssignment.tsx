import {useRef,useState} from "react";
import {Truck} from "lucide-react";
import {shippingQuoteRegion,type ShippingAssignmentInput,type ShippingAssignmentRead} from "@/lib/store/order-operational-shipping";
type Rate={id:string;region:string;currency:string;label?:string|null};
type Order={id:string;status:string;currency:string;shipping_cents:number;shipping_country?:string|null;shipping_rate_id?:string|null;commerce_quote?:unknown;operational_shipping?:ShippingAssignmentRead};
export function OrderShippingAssignment({order,rates,pending,onSave}:{order:Order;rates:Rate[];pending:boolean;onSave:(input:ShippingAssignmentInput)=>Promise<unknown>}){
 const read=order.operational_shipping;
 const region=shippingQuoteRegion(order.commerce_quote);
 const current=read?.assignment??null;
 const eligible=rates.filter(r=>r.region===region&&r.currency===order.currency);
 const amount=Number.isInteger(order.shipping_cents)&&typeof order.currency==="string"?new Intl.NumberFormat("en-MY",{style:"currency",currency:order.currency}).format(order.shipping_cents/100):"Unverified";
 const canEdit=read?.state==="ready"&&!!region&&["pending","paid","packed"].includes(order.status);
 return <section className="space-y-2 rounded-xl border border-border bg-card p-3" data-testid="order-shipping-assignment">
  <div className="flex items-center gap-2 text-sm font-semibold text-foreground"><Truck className="h-4 w-4 text-emerald-300" aria-hidden/>Shipping</div>
  <dl className="space-y-1 text-xs">
   <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted-foreground">Original checkout region</dt><dd>{region??"Not verified"}</dd></div>
   <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted-foreground">{region?"Original shipping charge":"Recorded shipping charge"}</dt><dd>{amount}</dd></div>
   <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted-foreground">Operational override</dt><dd>{read?.state!=="ready"?"Unavailable":current?.rate_id?current.rate_label??"Recorded choice":"None"}</dd></div>
  </dl>
  <p className="text-xs text-muted-foreground">Checkout records do not establish a historical courier name. An operational choice does not change the customer's shipping charge, currency or order total.</p>
  {canEdit?<ShippingEditor key={order.id+":"+(current?.id??"none")} orderId={order.id} currentId={current?.id??null} currentRate={current?.rate_id??null} rates={eligible} pending={pending} onSave={onSave}/>:<p className="text-xs text-muted-foreground">Shipping edits require a verified physical checkout and a current authorized order record.</p>}
 </section>;
}
function ShippingEditor({orderId,currentId,currentRate,rates,pending,onSave}:{orderId:string;currentId:string|null;currentRate:string|null;rates:Rate[];pending:boolean;onSave:(input:ShippingAssignmentInput)=>Promise<unknown>}){
 const [choice,setChoice]=useState(currentRate??"");
 const [working,setWorking]=useState(false);
 const [result,setResult]=useState<"idle"|"failed"|"saved">("idle");
 const active=useRef(false);
 const attempt=useRef<ShippingAssignmentInput|null>(null);
 const dirty=choice!==(currentRate??"");
 async function save(){
  if(active.current||pending||!dirty)return;
  if(!attempt.current)attempt.current={order_id:orderId,shipping_rate_id:choice||null,expected_id:currentId,operation_id:crypto.randomUUID()};
  active.current=true;setWorking(true);
  try{await onSave(attempt.current);setResult("saved");}
  catch{setResult("failed");}
  finally{active.current=false;setWorking(false);}
 }
 return <div className="space-y-2">
  <label className="block text-xs text-muted-foreground" htmlFor="operational-shipping-choice">Operational shipping choice</label>
  <select id="operational-shipping-choice" value={choice} disabled={pending||working||result!=="idle"} onChange={e=>setChoice(e.target.value)} className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm">
   <option value="">No override (use recorded destination)</option>
   {currentRate&&!rates.some(r=>r.id===currentRate)&&<option value={currentRate}>Previously recorded choice (rate unavailable)</option>}
   {rates.map(r=><option key={r.id} value={r.id}>{r.label||r.region}</option>)}
  </select>
  <button type="button" disabled={!dirty||pending||working||result==="saved"} onClick={()=>void save()} className="min-h-11 rounded-lg border border-emerald-400/40 px-3 text-sm text-emerald-200 disabled:opacity-50">{working?"Saving choice...":result==="failed"?"Retry exact choice":"Save shipping choice"}</button>
  {result==="failed"&&<p role="alert" className="text-xs text-rose-300">Choice not confirmed. Retry the same operation or refresh the order before making another change.</p>}
  {result==="saved"&&<p role="status" className="text-xs text-emerald-300">Choice recorded; refreshing the order.</p>}
 </div>;
}
