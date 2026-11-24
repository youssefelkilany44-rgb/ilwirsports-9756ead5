/** Existing first-purchase benefit, not an additional reward. Both callers pass
 * a service client and an actor ID from verified authentication, never input.
 * SQL finalizers repeat the same history predicate under the existing ledger lock.
 */
export async function readWelcomeEligibility(client:{from:(table:string)=>any},userId:string):Promise<boolean>{
  const {count,error}=await client.from("commerce_welcome_blocking_orders_v1")
    .select("id",{count:"exact",head:true}).eq("user_id",userId);
  if(error)throw new Error("QUOTE_READ_FAILED:welcome_eligibility");
  if(!Number.isSafeInteger(count)||count<0)throw new Error("QUOTE_ELIGIBILITY_UNAVAILABLE");
  const {data:claim,error:claimError}=await client.from("commerce_welcome_claims")
    .select("order_id").eq("user_id",userId).maybeSingle();
  if(claimError)throw new Error("QUOTE_READ_FAILED:welcome_claim");
  return count===0&&claim===null;
}
