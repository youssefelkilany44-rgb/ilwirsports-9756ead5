/** Recover ONLY a newly minted ticket ID after uncertain issuance. Never consume again. */
export async function recoverIssuedLibraryTicket(db: any, ticketId: string, entitlementId: string, userId: string, issuanceStartedAt: number): Promise<number | null> {
  try {
    const {data:ticket,error:ticketError}=await db.from("store_download_tickets")
      .select("id,entitlement_id,created_at,expires_at,redeemed_at,quota_deferred,issued_user_id").eq("id",ticketId).eq("entitlement_id",entitlementId).maybeSingle();
    if(ticketError||!ticket||ticket.id!==ticketId||ticket.entitlement_id!==entitlementId||ticket.redeemed_at!==null||ticket.quota_deferred!==true||ticket.issued_user_id!==userId) return null;
    const created=typeof ticket.created_at==="string"?Date.parse(ticket.created_at):NaN;
    const expires=typeof ticket.expires_at==="string"?Date.parse(ticket.expires_at):NaN;
    // Ticket schema has no user_id: ownership is bound via its entitlement FK.
    // Only recover a ticket created during this issuance, allowing small clock skew.
    const now=Date.now();
    if(!Number.isFinite(issuanceStartedAt)||!Number.isFinite(created)||!Number.isFinite(expires)||expires-created!==60000||created<issuanceStartedAt-1000||created>now+1000||expires<=now)return null;
    const {data:entitlement,error:entitlementError}=await db.from("product_entitlements")
      .select("id,user_id,status").eq("id",entitlementId).eq("user_id",userId).eq("status","active").maybeSingle();
    if(entitlementError||!entitlement||entitlement.id!==entitlementId||entitlement.user_id!==userId||entitlement.status!=="active")return null;
    // Redemption still atomically checks current entitlement and current asset.
    const remaining=Math.floor((expires-Date.now())/1000);
    return remaining>0&&remaining<=60?remaining:null;
  } catch {return null;}
}
