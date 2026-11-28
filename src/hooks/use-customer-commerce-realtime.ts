import {useEffect} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {createSafeChannel} from "@/integrations/supabase/safe-channel";
import {authBoot} from "@/lib/auth-boot";
import {customerCommerceInvalidation} from "@/lib/store/customer-commerce-refresh";

export function useCustomerCommerceRealtime(actor:string|null,revision:number){
 const qc=useQueryClient();
 useEffect(()=>{
  if(!actor)return;
  const current=()=>{const s=authBoot.getState();return s.authConfirmed&&s.user?.id===actor&&s.actorRevision===revision;};
  if(!current())return;
  const refresh=customerCommerceInvalidation(actor,revision,current,key=>{void qc.invalidateQueries({queryKey:key});});
  const stop=createSafeChannel("store-customer:"+actor+":"+revision,ch=>{
   ch.on("postgres_changes",{event:"INSERT",schema:"public",table:"store_customer_change_hints_v1",filter:"user_id=eq."+actor},refresh.notify)
     .on("postgres_changes",{event:"UPDATE",schema:"public",table:"store_customer_change_hints_v1",filter:"user_id=eq."+actor},refresh.notify);
  },status=>{if(status==="SUBSCRIBED")refresh.notify();});
  return ()=>{refresh.stop();stop();};
 },[actor,revision,qc]);
}
