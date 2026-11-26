import {createHash} from "node:crypto";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {issueConfirmToken,verifyConfirmToken} from "@/lib/mcp/tools/_confirm-token";
import {canonicalJson} from "@/lib/store/mutation-protocol.server";
import {merchantOrderNoteInput,merchantOrderNoteReceipt,merchantOrderNoteCommand,merchantOrderNoteResult} from "./order-note";
const TOOL="store_add_order_note";
export async function appendMerchantOrderNote(actor:string,raw:unknown){
 await assertStaff(actor,STORE_WRITE_ROLES);
 const input=merchantOrderNoteInput.parse(raw);
 const {data,error}=await (supabaseAdmin as any).rpc("append_merchant_order_note_v1",{p_actor:actor,p_order:input.order_id,p_operation:input.operation_id,p_body:input.body,p_internal:input.is_internal});
 if(error!==null){
  const message=String(error.message??"");
  if(message==="ORDER_NOTE_IDEMPOTENCY_CONFLICT")throw new Error("This operation ID belongs to a different note. Reconcile before starting a new operation.");
  if(message==="ORDER_NOTE_NOT_FOUND")throw new Error("Order not found.");
  throw new Error("Note could not be confirmed. Keep the same operation ID and retry.");
 }
 const receipt=merchantOrderNoteReceipt.parse(data);
 if(receipt.note_id!==input.operation_id||receipt.order_id!==input.order_id||receipt.is_internal!==input.is_internal)throw new Error("Note receipt could not be verified. Reconcile before retrying.");
 return receipt;
}
export async function manageMerchantOrderNote(actor:string,raw:unknown){
 await assertStaff(actor,STORE_WRITE_ROLES);
 const {confirm_token,...input}=merchantOrderNoteCommand.parse(raw);
 const fingerprint=createHash("sha256").update(canonicalJson(input)).digest("hex");
 if(!confirm_token){
  const {data,error}=await supabaseAdmin.from("orders").select("id").eq("id",input.order_id).maybeSingle();
  if(error!==null||data?.id!==input.order_id)throw new Error("Order unavailable.");
  return merchantOrderNoteResult.parse({state:"preview",order_id:input.order_id,operation_id:input.operation_id,is_internal:input.is_internal,body_length:input.body.length,confirm_token:issueConfirmToken({actorId:actor,tool:TOOL,target:input.order_id,fingerprint}),warning:input.is_internal?"Internal staff note only.":"This note is visible to the order owner. Confirm the exact text and visibility; no notification is sent."});
 }
 const verified=verifyConfirmToken({token:confirm_token,actorId:actor,tool:TOOL,target:input.order_id,fingerprint});
 if(!verified.ok)throw new Error(verified.code);
 return merchantOrderNoteResult.parse({state:"confirmed",receipt:await appendMerchantOrderNote(actor,input)});
}
