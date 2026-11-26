import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { adjustInventory, getInventoryAdjustmentHistory } from "@/lib/store/inventory-adjustment.functions";
import { inventoryReasonSchema, type InventoryReason, type InventoryAdjustmentResult } from "@/lib/store/inventory-adjustment-contract";
import type { z } from "zod";
import type { inventoryHistoryResultSchema } from "@/lib/store/inventory-adjustment-contract";

type Preview = Extract<InventoryAdjustmentResult,{mode:"preview"}>;
type History = z.infer<typeof inventoryHistoryResultSchema>;
const reasons:Record<InventoryReason,string>={count_correction:"Count correction",received:"Received stock",damaged:"Damaged",lost:"Lost",other:"Other correction"};
const control="min-h-11 rounded-md border border-border bg-card px-3 text-sm";

export function InventoryAdjustmentControl({variantId,stock,onChanged}:{variantId:string;stock:number;onChanged:()=>void}) {
  const adjust=useServerFn(adjustInventory);
  const loadHistory=useServerFn(getInventoryAdjustmentHistory);
  const [open,setOpen]=useState(false);
  const [target,setTarget]=useState(String(stock));
  const [reason,setReason]=useState<InventoryReason>("count_correction");
  const [preview,setPreview]=useState<Preview|null>(null);
  const [receipt,setReceipt]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [history,setHistory]=useState<History|null>(null);
  const inFlight=useRef(false);
  async function run(confirm:boolean) {
    if(inFlight.current)return;
    const value=Number(target);
    if(!/^\d+$/.test(target)||!Number.isSafeInteger(value)||value>1_000_000){
      setError("Enter an integer on-hand quantity from 0 to 1,000,000.");return;
    }
    if(confirm&&!preview)return;
    inFlight.current=true;setBusy(true);setError("");setReceipt("");
    try {
      const result=await adjust({data:confirm&&preview?{
        mode:"confirm",variant_id:variantId,new_stock:preview.new_stock,reason:preview.reason,
        snapshot:preview.snapshot,confirmation_token:preview.confirmation_token,
      }:{mode:"preview",variant_id:variantId,new_stock:value,reason}});
      if(result.mode==="refused"){
        setError(result.error.message);
        // A refusal of a later retry cannot resolve an earlier unknown commit.
        if(!uncertain){setPreview(null);setUncertain(false);onChanged();}
      } else if(result.mode==="preview")setPreview(result);
      else {
        setReceipt("Confirmed receipt "+result.receipt.audit_id+"; on-hand at adjustment "+result.receipt.after.stock);
        setPreview(null);setUncertain(false);setHistory(null);onChanged();
      }
    } catch {
      if(confirm)setUncertain(true);
      setError(confirm?"Confirmation outcome is unverified. Retain this exact preview; retry it or reconcile the receipt in history before any new count.":"Inventory preview unavailable. Refresh the current stock before retrying.");
    } finally {inFlight.current=false;setBusy(false);}
  }
  async function showHistory(cursor?:string) {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");
    try {
      const page=await loadHistory({data:{variant_id:variantId,limit:20,cursor}});
      setHistory(prev=>cursor&&prev?{...page,items:[...prev.items,...page.items]}:page);
    } catch {setError("Inventory history unavailable.");}
    finally {inFlight.current=false;setBusy(false);}
  }
  return <div className="w-full min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <span>On hand: {stock}</span>
      <button type="button" className={control} onClick={()=>{setOpen(v=>!v);if(!open&&!preview)setTarget(String(stock));}} disabled={busy} aria-expanded={open}>Adjust stock</button>
    </div>
    {open&&<div className="space-y-2 rounded-lg border border-border p-3">
      <label className="block">Counted on-hand units
        <input className={control+" w-full"} type="number" min={0} max={1_000_000} step={1} value={target}
          disabled={busy||!!preview} onChange={e=>setTarget(e.target.value)}/>
      </label>
      <label className="block">Adjustment reason
        <select className={control+" w-full"} value={reason} disabled={busy||!!preview} onChange={e=>setReason(inventoryReasonSchema.parse(e.target.value))}>
          {Object.entries(reasons).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {preview?<div className="space-y-2">
        <p>On hand {preview.snapshot.stock} to {preview.new_stock}; held {preview.snapshot.reserved}; available after {preview.new_stock-preview.snapshot.reserved}.</p>
        <p className="text-muted-foreground">Confirm only after checking the physical count. Existing reservations are preserved.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={control} disabled={busy} onClick={()=>void run(true)}>Confirm adjustment</button>
          <button type="button" className={control} disabled={busy||uncertain} onClick={()=>{setPreview(null);setError("");}}>Discard preview</button>
        </div>
      </div>:<button type="button" className={control} disabled={busy} onClick={()=>void run(false)}>Preview adjustment</button>}
      <button type="button" className={control} disabled={busy} onClick={()=>void showHistory()}>Manual adjustment history</button>
      {busy&&<p role="status">Checking inventory...<//p>}
      {uncertain&&<p role="alert">Do not submit another adjustment until the original outcome is reconciled. Keep the original confirmation for an identical retry.</p>}
      {error&&<p role="alert" className="break-words text-red-300">{error}</p>}
      {receipt&&<p role="status" className="break-all">{receipt}</p>}
      {history&&<div className="space-y-2">
        <p className="text-muted-foreground">Manual corrections only (not a complete sales or reservation movement ledger).</p>
        {history.items.length===0?<p>No manual adjustments recorded.</p>:history.items.map(item=><div key={item.id} className="border-t border-border pt-2">
          <p>{item.before.stock} to {item.after.stock}; {reasons[item.after.reason]}</p><p>{new Date(item.created_at).toLocaleString()}</p>
        </div>)}
        {history.next_cursor&&<button type="button" className={control} disabled={busy} onClick={()=>void showHistory(history.next_cursor??undefined)}>Load more</button>}
      </div>}
    </div>}
  </div>;
}
