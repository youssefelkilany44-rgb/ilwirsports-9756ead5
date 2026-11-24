// Store Brain operational analytics. Do not sum different currencies, and do not
// confuse an event amount or gross order-line amount with reconciled capture.
type Event = { event?: unknown; mode?: unknown; amount_cents?: unknown; currency?: unknown };
type AmountBucket = { events: number; knownCents: number; invalid: number };
const validCurrency = (v:unknown):v is string => typeof v==="string" && /^[A-Z]{3}$/.test(v);
const validAmount = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>=0;
const safeAdd = (a:number,b:number) => Number.isSafeInteger(a+b)?a+b:null;
function eventBuckets(events:readonly Event[]){
 const byCurrency=new Map<string,AmountBucket>();
 let checkoutStarts=0,paidOrders=0,unknownCurrencyEvents=0,invalidValueEvents=0,excludedUnknownMode=0;
 for(const event of events){
  if(event.mode!=="live"){if(event.mode!=="sandbox"&&event.mode!=="preview"&&event.mode!=="free")excludedUnknownMode++;continue;}
  if(event.event==="checkout_start"){checkoutStarts++;continue;}
  if(event.event!=="payment_success")continue;
  paidOrders++;
  if(!validCurrency(event.currency)){unknownCurrencyEvents++;continue;}
  const row=byCurrency.get(event.currency)??{events:0,knownCents:0,invalid:0};
  row.events++;
  const sum=validAmount(event.amount_cents)?safeAdd(row.knownCents,event.amount_cents):null;
  if(sum===null){row.invalid++;invalidValueEvents++;}else row.knownCents=sum;
  byCurrency.set(event.currency,row);
 }
 return {byCurrency,checkoutStarts,paidOrders,unknownCurrencyEvents,invalidValueEvents,excludedUnknownMode};
}
export function summarizeEventMoney(current:readonly Event[],previous:readonly Event[]){
 const c=eventBuckets(current),p=eventBuckets(previous);
 const currencies=[...new Set([...c.byCurrency.keys(),...p.byCurrency.keys()])].sort();
 const rows=currencies.map(currency=>{
  const a=c.byCurrency.get(currency)??{events:0,knownCents:0,invalid:0};
  const b=p.byCurrency.get(currency)??{events:0,knownCents:0,invalid:0};
  // Unknown-currency events might belong to ANY bucket; do not show a false complete total.
  const valueCents=a.invalid||c.unknownCurrencyEvents?null:a.knownCents;
  const previousValueCents=b.invalid||p.unknownCurrencyEvents?null:b.knownCents;
  return {currency,eventCount:a.events,previousEventCount:b.events,invalidEvents:a.invalid,previousInvalidEvents:b.invalid,valueCents,previousValueCents,
   aovCents:valueCents!==null&&a.events>0?Math.round(valueCents/a.events):null,
   deltaPct:valueCents!==null&&previousValueCents!==null&&previousValueCents>0?(valueCents-previousValueCents)/previousValueCents:null};
 });
 return {rows,checkoutStarts:c.checkoutStarts,paidOrders:c.paidOrders,unknownCurrencyEvents:c.unknownCurrencyEvents,invalidValueEvents:c.invalidValueEvents,previousUnknownCurrencyEvents:p.unknownCurrencyEvents,previousInvalidValueEvents:p.invalidValueEvents,excludedUnknownMode:c.excludedUnknownMode,previousExcludedUnknownMode:p.excludedUnknownMode,basis:"recorded_live_payment_events_not_capture" as const};
}
type Order = {payment_mode?:unknown;currency?:unknown;order_items?:Array<{product_id?:string|null;product_title?:string|null;quantity?:number|null;unit_price_cents?:number|null}>|null};
export type SegmentedProductLine={key:string;id:string;slug:string|null;title:string;kind:"paid"|"free";currency:string|null;units:number;revenueCents:number|null;invalidLines:number};
export function summarizeProductLineValues(orders:readonly Order[]){
 const rows=new Map<string,SegmentedProductLine>();
 const productIds=new Set<string>();
 let unknownModeOrders=0,invalidLineCount=0,unknownCurrencyOrders=0,unresolvedProductLines=0;
 for(const order of orders){
  if(order.payment_mode!=="live"&&order.payment_mode!=="free"){if(order.payment_mode!=="sandbox")unknownModeOrders++;continue;}
  const free=order.payment_mode==="free";
  const currency=free?null:validCurrency(order.currency)?order.currency:null;
  if(!free&&currency===null)unknownCurrencyOrders++;
  for(const item of order.order_items??[]){
   const id=item.product_id??null;
   if(id)productIds.add(id);
   if(!id){unresolvedProductLines++;continue;}
   const kind=free?"free":"paid";
   const key=JSON.stringify([id,kind,currency]);
   const row=rows.get(key)??{key,id,slug:null,title:item.product_title??"Untitled",kind,currency,units:0,revenueCents:free||currency!==null?0:null,invalidLines:0} as SegmentedProductLine;
   if(!validAmount(item.quantity)||item.quantity===0){invalidLineCount++;row.invalidLines++;if(!free)row.revenueCents=null;rows.set(key,row);continue;}
   const units=safeAdd(row.units,item.quantity);
   if(units===null){invalidLineCount++;row.invalidLines++;if(!free)row.revenueCents=null;rows.set(key,row);continue;}
   row.units=units;
   if(!free){
    const value=validAmount(item.unit_price_cents)?item.quantity*item.unit_price_cents:null;
    if(value===null||!validAmount(value)){invalidLineCount++;row.invalidLines++;row.revenueCents=null;}
    else if(row.revenueCents!==null){const sum=safeAdd(row.revenueCents,value);if(sum===null){invalidLineCount++;row.invalidLines++;}row.revenueCents=sum;}
   }
   rows.set(key,row);
  }
 }
 // Rank independently by units, never by a cross-currency nominal amount.
 const ranked=[...rows.values()].sort((a,b)=>b.units-a.units||a.key.localeCompare(b.key));
 return {rows:ranked,productIds:[...productIds],unknownModeOrders,invalidLineCount,unknownCurrencyOrders,unresolvedProductLines,basis:"recorded_order_creation_cohort_gross_lines_not_net_revenue" as const};
}
