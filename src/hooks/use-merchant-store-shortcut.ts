import {useEffect} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {useAuth} from "@/lib/auth";
import {authBoot} from "@/lib/auth-boot";
import {useIsAuthLapsed} from "@/lib/auth-lapse";
import {useStaffLens} from "@/hooks/use-staff-lens";
import {customerReadKey,readForCustomer} from "@/lib/store/customer-read-scope";
import {getMerchantStoreWorkCount} from "@/lib/store/merchant-orders-query.functions";
import {createSafeChannel} from "@/integrations/supabase/safe-channel";

export function useMerchantStoreShortcut() {
  const {user,authConfirmed,actorRevision}=useAuth();
  const lapsed=useIsAuthLapsed();
  const {permissions,isAdmin}=useStaffLens();
  const actor=authConfirmed&&!lapsed?user?.id??null:null;
  const merchantMode=!!actor&&(isAdmin||permissions.canRefund);
  const fn=useServerFn(getMerchantStoreWorkCount);
  const qc=useQueryClient();
  const queryKey=customerReadKey("merchant-store-work-count",actor,actorRevision);
  const query=useQuery({
    queryKey, enabled:merchantMode, retry:false, staleTime:0,
    refetchOnWindowFocus:"always", refetchOnReconnect:"always",
    queryFn:({signal})=>readForCustomer({actor,revision:actorRevision,signal,current:authBoot.getState,read:transport=>fn(transport)}),
    meta:{errorHandledLocally:true},
  });
  useEffect(()=>{
    if(!merchantMode||!actor)return;
    const refresh=()=>void qc.invalidateQueries({queryKey:customerReadKey("merchant-store-work-count",actor,actorRevision)});
    return createSafeChannel("merchant-store-work:"+actor+":"+actorRevision,
      ch=>ch.on("postgres_changes",{event:"*",schema:"public",table:"orders"},refresh),
      status=>{if(status==="SUBSCRIBED")refresh();});
  },[merchantMode,actor,actorRevision,qc]);
  const count=query.data?.count;
  return {merchantMode,count:merchantMode&&!query.isError&&Number.isSafeInteger(count)&&count!>=0?count!:null};
}
