import {customerReadKey} from "./customer-read-scope";
const namespaces=["my-orders","my-library","my-free-reward-receipt","purchase-receipt","cart","checkout-rails"] as const;
export function customerCommerceInvalidation(actor:string,revision:number,isCurrent:()=>boolean,invalidate:(key:readonly unknown[])=>void){
 let stopped=false;
 return {
  notify(){
    if(!stopped&&isCurrent()){
      for(const namespace of namespaces)invalidate(customerReadKey(namespace,actor,revision));
      // R145: Also refresh waiting-payment Store Orders badge and competition eligibility on settlement.
      invalidate(["customer-waiting-orders-count"]);
      invalidate(["flex-me-in-season"]);
    }
  },
  stop(){stopped=true;},
 };
}
