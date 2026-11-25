import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {readCustomerOrderNotes} from "./customer-order-notes.server";

export const getMyOrderNotes=createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({order_id:z.string().uuid()}).strict())
  .handler(({data,context})=>readCustomerOrderNotes(context.supabase,context.userId,data.order_id));
