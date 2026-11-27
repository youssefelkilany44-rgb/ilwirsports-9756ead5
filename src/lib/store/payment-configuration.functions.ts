import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { configCommand,paymentHistoryInput } from "./payment-configuration";
export const getPaymentConfiguration=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .handler(async({context})=>{const m=await import("./payment-configuration.server");return m.readPaymentConfiguration(context.userId);});
export const confirmPaymentConfiguration=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>configCommand.parse(raw))
 .handler(async({data,context})=>{const m=await import("./payment-configuration.server");await m.assertPaymentSettingsWriteAuthority(context.userId);return m.managePaymentConfiguration(context.userId,data);});
export const getPaymentConfigurationHistory=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>paymentHistoryInput.parse(raw))
 .handler(async({data,context})=>{const m=await import("./payment-configuration.server");return m.readPaymentConfigurationHistory(context.userId,data);});
