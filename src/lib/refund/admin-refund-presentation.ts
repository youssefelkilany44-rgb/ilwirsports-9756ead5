/** Refund UI may describe success only from a complete, settled server receipt. */
export type RefundPresentation={tone:"success"|"warning"|"error";message:string;analyticsAmountCents:number|null};
export function presentAdminRefund(receipt:unknown,order:{payment_mode?:unknown;total_cents?:unknown}|null|undefined):RefundPresentation{
 const r=receipt&&typeof receipt==="object"?receipt as Record<string,unknown>:{};
 const noAnalytics=(tone:RefundPresentation["tone"],message:string):RefundPresentation=>({tone,message,analyticsAmountCents:null});
 if(r.status==="processing")return noAnalytics("warning","Refund is still processing. Check its status before retrying; do not start another refund.");
 if(r.status==="UNVERIFIED")return noAnalytics("warning","Refund outcome is unverified. Reconcile the provider record before retrying.");
 if(r.status==="failed")return noAnalytics("error","Refund attempt failed. No successful refund was confirmed.");
 if(r.status!=="refunded"||typeof r.providerRef!=="string"||!r.providerRef.trim()||typeof r.amount!=="number"||!Number.isSafeInteger(r.amount)||r.amount<=0||typeof r.alreadyApplied!=="boolean")return noAnalytics("warning","Refund result could not be verified. Refresh and reconcile before starting another refund.");
 if(order?.payment_mode==="sandbox")return noAnalytics("success",r.alreadyApplied?"Sandbox refund was already recorded.":"Sandbox refund recorded; this is not a real-money refund.");
 if(order?.payment_mode!=="live")return noAnalytics("warning","Refund recorded, but the original payment environment is unverified.");
 return {tone:"success",message:r.alreadyApplied?"Refund was already confirmed. No additional refund was issued.":"Refund confirmed and recorded.",analyticsAmountCents:!r.alreadyApplied&&r.amount===order.total_cents?r.amount:null};
}
