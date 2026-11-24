import { createHash } from "node:crypto";
import { matchesKitPriceReceipt } from "@/lib/store/merchant-audit-replay";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

const KIT_CODES = ["signal-jersey", "match-kit", "complete-player-system"] as const;
type KitCode = typeof KIT_CODES[number];
type PriceMap = Record<KitCode, number>;
type Expected = {
  product_price: number;
  packages: Record<string, number>;
  variants: Record<string, number>;
};

export function kitPricesFromInput(input: {
  signal_jersey_cents: number;
  match_kit_cents: number;
  complete_player_system_cents: number;
}): PriceMap {
  return {
    "signal-jersey": input.signal_jersey_cents,
    "match-kit": input.match_kit_cents,
    "complete-player-system": input.complete_player_system_cents,
  };
}

export function kitPriceFingerprint(
  actorId: string, productId: string, expected: Expected, next: PriceMap,
) {
  return createHash("sha256").update(JSON.stringify({
    tool: "store_manage_kit_prices", actorId, productId, expected, next,
  })).digest("hex");
}

async function readSnapshot(productId: string): Promise<
  | { ok: true; expected: Expected; variant_count: number; sku_counts: Record<string, number> }
  | { ok: false; code: string; message: string }
> {
  const sb = supabaseServiceRole();
  const { data: product, error } = await sb.from("products")
    .select("id,price_cents,is_active,status,requires_package")
    .eq("id", productId).maybeSingle();
  if (error) return { ok:false,code:"read_failed",message:"Could not read product." };
  if (!product) return { ok:false,code:"not_found",message:"Product not found." };
  if (product.status !== "published" || product.is_active !== true || product.requires_package !== true) {
    return { ok:false,code:"not_live_kit",message:"Expected a live, package-required store product." };
  }
  const [p, v] = await Promise.all([
    sb.from("product_packages").select("id,code,price_cents").eq("product_id", productId)
      .order("code", {ascending:true}).limit(10),
    sb.from("product_variants").select("id,package_id,price_cents").eq("product_id",productId)
      .order("id", {ascending:true}).limit(101),
  ]);
  if (p.error || v.error) return {ok:false,code:"read_failed",message:"Could not read complete kit prices."};
  if (p.data?.length !== 3 || v.data?.length !== 30) {
    return {ok:false,code:"unexpected_kit_shape",message:"Kit must currently have exactly 3 packages and 30 variants."};
  }
  const rows=p.data as Array<{id:string;code:string;price_cents:number}>;
  const set=new Set(rows.map(row=>row.code));
  if (KIT_CODES.some(k=>!set.has(k)) || set.size!==3) {
    return {ok:false,code:"unexpected_kit_shape",message:"Package codes no longer match the canonical three kits."};
  }
  const packages=Object.fromEntries(rows.map(row=>[row.code,row.price_cents]));
  const codeById=new Map(rows.map(row=>[row.id,row.code]));
  const variants:Record<string,number>={};
  const counts:Record<string,number>={};
  for(const row of v.data as Array<{id:string;package_id:string|null;price_cents:number}>){
    const code=codeById.get(row.package_id??"");
    if(!code)return {ok:false,code:"unknown_package",message:"A kit variant has no known package."};
    variants[row.id]=row.price_cents;
    counts[code]=(counts[code]??0)+1;
  }
  if(KIT_CODES.some(k=>counts[k]!==10)){
    return {ok:false,code:"unexpected_kit_shape",message:"Expected 10 size variants per kit."};
  }
  return {ok:true,expected:{product_price:product.price_cents,packages,variants},variant_count:v.data.length,sku_counts:counts};
}

export default defineTool({
  name:"store_manage_kit_prices",
  title:"Store: preview and atomically update three ILWIR kit prices",
  description:
    "Staff only (admin/super_admin/store_manager). Update Signal Jersey, Match Kit and Complete Player System base prices in MYR cents consistently across product, all 3 package rows and all 30 existing size variants. First call previews existing/target prices and returns diff_hash; confirm=true with the same input and hash applies ONE atomic server-side transaction with audit and idempotency. Does not alter stock, size, SKU, order history, member discounts, product media or shipping. Never invent requested prices. If blocked, report the error code instead of using arbitrary SQL.",
  inputSchema:{
    product_id:z.string().uuid(),
    prices:z.object({
      signal_jersey_cents:z.number().int().min(100).max(10000000),
      match_kit_cents:z.number().int().min(100).max(10000000),
      complete_player_system_cents:z.number().int().min(100).max(10000000),
    }).strict(),
    confirm:z.boolean().default(false),
    diff_hash:z.string().regex(/^[0-9a-f]{64}$/).optional(),
  },
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  handler:async(input,ctx)=>{
    const guard=await requireStaff(ctx,STORE_ROLES);
    if(!guard.ok)return guardStaffError(guard);
    try{
      const replay=async()=>{
        if(!input.confirm || !input.diff_hash)return null;
        const key=createHash("sha256").update("mcp-kit-prices:"+input.diff_hash).digest("hex");
        const {data:prior,error:historyError}=await supabaseServiceRole().from("store_audit_log")
          .select("id,actor,action,entity_id,after").eq("idempotency_key",key).maybeSingle();
        if(historyError)return errorResult("Could not check prior kit updates.","audit_read_failed");
        if(prior){
          if(prior.actor===guard.userId&&prior.entity_id===input.product_id&&
             prior.action==="mcp.store_manage_kit_prices"&&
             matchesKitPriceReceipt(prior.after, kitPricesFromInput(input.prices))){
            return jsonResult({mode:"already_applied",changed:false,audit_id:prior.id},"kit_prices");
          }
          return errorResult("This preview key was already used for a different or unverifiable operation. Preview the requested prices again.","idempotency_conflict");
        }
        return null;
      };
      const prior=await replay();
      if(prior)return prior;
      const current=await readSnapshot(input.product_id);
      if(!current.ok)return (await replay()) ?? errorResult(current.message,current.code);
      const next=kitPricesFromInput(input.prices);
      const hash=kitPriceFingerprint(guard.userId,input.product_id,current.expected,next);
      if(!input.confirm){
        return jsonResult({
          mode:"preview",product_id:input.product_id,from:current.expected.packages,
          to:next,base_price_before_cents:current.expected.product_price,
          base_price_after_cents:next["signal-jersey"],variants_covered:current.variant_count,
          diff_hash:hash,confirmation_required:true,requires_connector_confirmation:true,
          note:"Product, packages and all size variants change together only after confirmation. Member discounts remain separate.",
        },"kit_prices");
      }
      if(!input.diff_hash) return errorResult("Run preview and provide its diff_hash.","diff_hash_required");
      if(hash!==input.diff_hash) {
        // No arbitrary replay: refresh and preview if product or prices changed.
        return (await replay()) ?? errorResult("Kit prices or requested input changed after preview; run a new preview.","stale_preview");
      }
      const key=createHash("sha256").update("mcp-kit-prices:"+hash).digest("hex");
      const {data,error}=await supabaseServiceRole().rpc("mcp_confirm_merch_kit_prices",{
        p_actor:guard.userId,p_product:input.product_id,p_expected:current.expected,p_prices:next,p_key:key,
      });
      if(error){
        const message = String(error.message ?? "");
        const code=message.includes("MERCHANT_IDEMPOTENCY_CONFLICT")?"idempotency_conflict":message.includes("MERCHANT_STALE")?"stale_preview":"apply_failed";
        return errorResult(code==="stale_preview"?
          "The kit changed while confirming. Preview again.":code==="idempotency_conflict"?
          "This confirmation key belongs to a different operation. Preview again.":"Could not apply the atomic kit price change; no partial update was committed.",code);
      }
      return jsonResult({mode:(data as {already_applied?:boolean})?.already_applied?"already_applied":"applied",...data,product_id:input.product_id,prices:next},"kit_prices");
    }catch{return errorResult("Could not process kit prices safely. No partial changes were requested.","tool_error");}
  },
});
