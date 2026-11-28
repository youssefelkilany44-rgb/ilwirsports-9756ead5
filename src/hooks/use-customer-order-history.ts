import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {getMyOrders} from "@/lib/orders.functions";
import {authBoot} from "@/lib/auth-boot";
import {customerReadKey,readForCustomer,requireCustomerOrderList} from "@/lib/store/customer-read-scope";
import {useCustomerCommerceRealtime} from "@/hooks/use-customer-commerce-realtime";

export function useCustomerOrderHistory(actor:string|null,revision:number){
 const fn=useServerFn(getMyOrders);
 useCustomerCommerceRealtime(actor,revision);
 return useQuery({
  queryKey:customerReadKey("my-orders",actor,revision),
  queryFn:({signal})=>readForCustomer({actor,revision,signal,current:()=>authBoot.getState(),read:async transport=>requireCustomerOrderList(await fn(transport))}),
  enabled:!!actor,placeholderData:undefined,staleTime:30_000,retry:1,
  refetchOnWindowFocus:"always",refetchOnReconnect:"always",meta:{errorHandledLocally:true},
 });
}
