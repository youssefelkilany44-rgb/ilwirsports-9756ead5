import {useRef,useState} from "react";
import type {CheckoutHistoricalReceipt} from "@/lib/store/checkout-recovery-contract";
import type {CheckoutReentryFields} from "@/lib/store/checkout-exact-reentry";
export function CheckoutExactReplayForm({receipt,guest,itemsReady,onSubmit,onCancel}:{
 receipt:CheckoutHistoricalReceipt;guest:boolean;itemsReady:boolean;onSubmit:(fields:CheckoutReentryFields)=>Promise<void>;onCancel:()=>void;
}){
 const [fields,setFields]=useState<CheckoutReentryFields>({digital:false,email:"",name:"",phone:"",address:"",city:"",postcode:"",country:"Malaysia",notes:"",reward:"",gift:""});
 const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);const submitting=useRef(false);
 const field=(key:Exclude<keyof CheckoutReentryFields,"digital">,label:string,required=false,type="text")=><label className="block text-sm" key={key}>{label}<input type={type} required={required} value={fields[key]} disabled={busy} onChange={e=>setFields(f=>({...f,[key]:e.target.value}))} className="mt-1 block w-full rounded-lg border border-border bg-background p-3 text-foreground" autoComplete="off"/></label>;
 return <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={async e=>{
   e.preventDefault();if(submitting.current||!itemsReady)return;submitting.current=true;setBusy(true);setFailed(false);
   try{await onSubmit(fields);}catch{setFailed(true);}finally{submitting.current=false;setBusy(false);}
 }}>
   <h2 className="font-semibold">Re-enter the original checkout details</h2>
   <p className="text-sm text-mist">Order {receipt.order_id.slice(0,8)}. Enter the same details you submitted originally, including any reward or gift. We verify the existing order against its original request; this cannot create an order or start payment. Contact support if the original details are unavailable.</p>
   {!itemsReady&&<p role="alert" className="text-sm">Restore your original guest basket and personalization first. No new order will be created.</p>}
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fields.digital} disabled={busy} onChange={e=>setFields(f=>({...f,digital:e.target.checked}))}/> Original order contained digital items only</label>
   {guest&&field("email","Original email",true,"email")}
   {field("name","Original name",true)}{field("phone","Original phone",true,"tel")}
   {!fields.digital&&<>{field("address","Original address",true)}{field("city","Original city",true)}{field("postcode","Original postcode",true)}</>}
   {(!fields.digital||guest)&&field("country","Original country",true)}
   {field("notes",guest?"Original notes (only if used)":"Original notes")}
   {field("reward","Original reward code (if used)")}{field("gift","Original gift variant reference (if selected)")}
   {failed&&<p role="alert" className="text-sm">The original request could not be verified. No new order or payment was started. Check the details or contact support.</p>}
   <button type="submit" disabled={busy||!itemsReady} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-onyx">{busy?"Verifying original request...":"Verify original request"}</button>
   <button type="button" disabled={busy} onClick={onCancel} className="ml-3 min-h-11 text-sm underline">Cancel</button>
 </form>;
}
