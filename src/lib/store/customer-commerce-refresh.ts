import {customerReadKey} from "./customer-read-scope";
const namespaces=["my-orders","my-library","my-free-reward-receipt","purchase-receipt","cart","checkout-rails"] as const;
export function customerCommerceInvalidation(actor:string,revision:number,isCurrent:()=>boolean,invalidate:(key:readonly unknown[])=>void){
 let stopped=false;
 return {
  notify(){if(!stopped&&isCurrent())for(const namespace of namespaces)invalidate(customerReadKey(namespace,actor,revision));},
  stop(){stopped=true;},
 };
}
