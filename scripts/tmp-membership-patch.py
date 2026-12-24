from pathlib import Path

p = Path("src/lib/membership-billing.functions.ts")
s = p.read_text()

old = '''    if(resolved?.reason==="switch_required" && typeof sibling==="string" && ["plus","pro","elite"].includes(sibling)){
      // R183: the provider object is real, so record it before the switch decision can
      // throw. A member who switches and comes back must find the billing they already
      // started, not an in_progress row with every id null. Nothing is entitled here:
      // the resolver refused, so no perks follow this row until a resolve succeeds.
      await db.from("membership_billing_intents")
        .update({provider_ref:sub.id,recurring_billing_id:sub.id,checkout_url:sub.url,updated_at:new Date().toISOString()})
        .eq("id",id).eq("user_id",userId).is("provider_ref",null);
      throw Error(resolveSwitchRefusalCode(data.confirm_switch, sibling));
    }'''

new = '''    if(resolved?.reason==="switch_required" && typeof sibling==="string" && ["plus","pro","elite"].includes(sibling)){
      // R183b (2026-12-25): the provider object is real, but it must NOT be written onto
      // the intent here. The resolver writes provider ids only together with
      // state='ready'; a pending in_progress row carrying ids can only answer
      // pending_outcome_reconciliation, which locked the member out of every checkout.
      // The provider object stays findable by its own reference (mem_<intent>) through
      // the normal recovery path, so record an audit event only and leave the row
      // invariant intact.
      try{
        await db.from("membership_billing_events").insert({
          provider:"hitpay",
          event_id:"switch_after_provider:"+sub.id,
          event_type:"membership_switch_required_after_provider",
          provider_ref:sub.id,
          user_id:userId,
          tier:data.tier,
          payload:{intent_id:id,sibling_tier:sibling,confirm_switch:data.confirm_switch===true,checkout_url_present:Boolean(sub.url)},
          processed_at:new Date().toISOString(),
        });
      }catch(e){ console.warn("[membership] switch audit failed",e); }
      throw Error(resolveSwitchRefusalCode(data.confirm_switch, sibling));
    }'''

assert s.count(old) == 1, f"expected 1 match, found {s.count(old)}"
p.write_text(s.replace(old, new))
print("patched OK")
