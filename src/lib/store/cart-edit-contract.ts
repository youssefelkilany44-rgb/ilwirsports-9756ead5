type CartEdit = {id:string;quantity:number};
type Row = Record<string,any>;
// Do not let the production soft-fallback HTTP 200 envelope turn into an
// empty cart or a falsely successful customer write.
export function requireCartRead(value:unknown):Row {
 const r=value as Row|null;
 if(!r||r.fallback===true||!Array.isArray(r.items)) throw Error("We couldn't load your bag. Please try again.");
 return r;
}
export function requireCartEdit(value:unknown,expected?:CartEdit):{ok:true} {
 const r=value as Row|null;
 if(!r||r.fallback===true||r.ok!==true||(expected&&(r.id!==expected.id||r.quantity!==expected.quantity)))
  throw Error("Your bag couldn't be updated. Please try again.");
 return {ok:true};
}
// Only line quantities and their display subtotal are optimistic. Discounts,
// shipping and payable totals remain the server quote's responsibility.
export function optimisticCartQuantity(raw:Row,edit:CartEdit,source:"live"|"preview"):Row {
 const items=(raw.items as Row[]).map(row=>row.id===edit.id?{
  ...row,quantity:edit.quantity,
  ...(source==="preview"?{line_cents:row.unit_price_cents*edit.quantity}:{})
 }:row).filter(row=>row.quantity>0);
 const subtotal=items.reduce((sum,row)=>sum+row.quantity*(source==="preview"?row.unit_price_cents:(row.product_variants?.price_cents??row.product_variants?.products?.price_cents??0)),0);
 return {...raw,items,...(source==="preview"?{subtotal_cents:subtotal}:{subtotal})};
}
