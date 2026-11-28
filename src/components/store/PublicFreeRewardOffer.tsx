import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Gift} from "lucide-react";
import {getPublicFreeRewardOffer} from "@/lib/store/free-reward-public-offer.functions";
import {publicFreeRewardOfferSchema,type PublicFreeRewardOffer} from "@/lib/store/free-reward-public-offer";

export function FreeRewardOfferCard({offer,signedIn}:{offer:PublicFreeRewardOffer;signedIn:boolean}){
 return <aside data-testid="free-claim-reward-offer" className="mb-3 rounded-2xl border border-gold/35 bg-gold/5 p-3">
  <div className="flex items-start gap-3">
   <Gift className="mt-1 h-5 w-5 shrink-0 text-gold" aria-hidden="true"/>
   <div className="min-w-0">
    <p className="text-sm font-bold text-pearl">A free gift, plus a possible {offer.percent}% reward</p>
    <p className="mt-1 text-xs leading-relaxed text-mist">{signedIn?"Claim with your account.":"Sign in before claiming to qualify."} Eligible new free claims may receive {offer.percent}% off a first eligible paid purchase. One reward per account; use within {offer.expiry_days} {offer.expiry_days===1?"day":"days"} of issue. Eligible items, prices and other discounts are checked at checkout.</p>
    <p className="mt-1 text-xs text-mist">Not added to previous claims. Your confirmed reward will appear after a qualifying claim.</p>
   </div>
  </div>
 </aside>;
}

export function PublicFreeRewardOffer({productId,signedIn}:{productId:string;signedIn:boolean}){
 const read=useServerFn(getPublicFreeRewardOffer);
 const query=useQuery({
  queryKey:["public-free-claim-reward",productId],
  queryFn:()=>read({data:{product_id:productId}}),
  staleTime:0,retry:false,refetchOnWindowFocus:true,refetchOnReconnect:true,
  meta:{errorToastHandledLocally:true},
 });
 // Do not keep stale offer copy visible while a policy is being revalidated.
 if(query.isFetching||query.isError)return null;
 const result=publicFreeRewardOfferSchema.safeParse(query.data);
 return result.success?<FreeRewardOfferCard offer={result.data} signedIn={signedIn}/>:null;
}
