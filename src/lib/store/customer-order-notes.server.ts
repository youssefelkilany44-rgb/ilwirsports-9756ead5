import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {Database} from "@/integrations/supabase/types";

const rowSchema=z.object({id:z.string().uuid(),order_id:z.string().uuid(),body:z.string(),created_at:z.string(),is_internal:z.literal(false),orders:z.object({user_id:z.string().uuid()})});
const uuid=z.string().uuid();
export const CUSTOMER_NOTE_LIMIT=20;

/** Use the caller's RLS-bound client, never service role. The inner ownership
 * predicate also protects staff who are viewing their own customer account. */
export async function readCustomerOrderNotes(client:SupabaseClient<Database>,actor:string,orderId:string){
  uuid.parse(actor);uuid.parse(orderId);
  const {data,error}=await client.from("order_notes")
    .select("id,order_id,body,created_at,is_internal,orders!inner(user_id)")
    .eq("order_id",orderId).eq("is_internal",false).eq("orders.user_id",actor)
    .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(CUSTOMER_NOTE_LIMIT+1);
  if(error)throw new Error("Order updates unavailable. Try again.");
  const parsed=z.array(rowSchema).safeParse(data);
  if(!parsed.success||parsed.data.some(r=>r.orders.user_id!==actor||r.order_id!==orderId))throw new Error("Order updates unavailable. Try again.");
  return {notes:parsed.data.slice(0,CUSTOMER_NOTE_LIMIT).map(({id,body,created_at})=>({id,body,created_at})),has_more:parsed.data.length>CUSTOMER_NOTE_LIMIT};
}
