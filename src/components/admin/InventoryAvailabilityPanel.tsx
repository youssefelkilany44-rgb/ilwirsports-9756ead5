import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getInventoryLevels,getLowStock } from "@/lib/store/inventory-levels.functions";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";
import { Button } from "@/components/ui/button";

export function InventoryAvailabilityPanel(){
 const levels=useServerFn(getInventoryLevels);
 const low=useServerFn(getLowStock);
 const [onlyLow,setOnlyLow]=useState(true);
 const [cursors,setCursors]=useState<(string|undefined)[]>([undefined]);
 const cursor=cursors.at(-1);
 const data=useQuery({queryKey:["admin","store","inventory-levels",onlyLow,cursor],
   queryFn:()=>onlyLow?low({data:{cursor,limit:50,threshold:LOW_STOCK_THRESHOLD}}):levels({data:{cursor,limit:50}}),
   staleTime:0});
 return <section className="mt-4 rounded-xl border border-border bg-card p-4 space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 className="font-semibold">Variant availability</h2><p className="text-xs text-muted-foreground">Global on-hand less checkout holds; not warehouse allocations.</p></div>
   <label className="flex items-center gap-2 text-sm min-h-11"><input type="checkbox" checked={onlyLow}
    onChange={e=>{setOnlyLow(e.target.checked);setCursors([undefined]);}}/>Low available stock only</label>
  </div>
  {data.isPending?<p role="status">Loading inventory...</p>:data.isError?<div role="alert"><p>Inventory unavailable.</p><Button variant="outline" onClick={()=>void data.refetch()}>Retry</Button></div>:<>
   <p className="text-xs text-muted-foreground">{data.data.scanned} variants scanned on this page. {onlyLow?"Available below "+LOW_STOCK_THRESHOLD+" or reconciliation required.":""}</p>
   {data.data.items.length===0?<p className="text-sm">{data.data.complete&&cursors.length===1?"No matching variants.":"No matches on this page."}</p>:<div className="divide-y divide-border">
    {data.data.items.map(row=><div key={row.variant_id} className="py-3 flex flex-wrap justify-between gap-2">
     <div className="min-w-0"><p className="font-medium break-words">{row.title}</p><p className="text-xs text-muted-foreground break-all">{[row.sku,row.size,row.color].filter(Boolean).join(" / ")||row.variant_id}</p>
      <p className="text-xs">{!row.policy_supported?"Policy needs review":row.preorder?"Preorder":row.finite?"Finite inventory":"Not stock-gated"}{!row.catalog_live?" / Not live":""}</p></div>
     <div className="text-sm"><p>On hand {row.on_hand} · Held {row.reserved}</p>
      {row.reconciliation_required?<p className="text-rose-300">Reconciliation required</p>:<p>Available {row.available}</p>}</div>
    </div>)}
   </div>}
   <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={cursors.length===1||data.isFetching} onClick={()=>setCursors(old=>old.slice(0,-1))}>Previous</Button>
   <Button variant="outline" disabled={data.data.complete||!data.data.next_cursor||data.isFetching} onClick={()=>{if(data.data.next_cursor)setCursors(old=>[...old,data.data.next_cursor!]);}}>Next</Button>
   <Button variant="ghost" disabled={data.isFetching} onClick={()=>void data.refetch()}>Refresh</Button></div>
  </>}
 </section>;
}
