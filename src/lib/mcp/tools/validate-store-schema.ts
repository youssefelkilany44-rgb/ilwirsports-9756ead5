import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper } from "../domains/developer-reference.server";
import { checkSchemaPayload, visibleDefinition } from "../domains/developer-guidance.server";
import { productCreateContract } from "@/lib/store/product-contract";

// Reuse the actual merchant contract and its documented product-kind default.
const canonicalCreate = z.preprocess(value => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (obj.product_kind == null) return { ...obj, product_kind: "physical" };
  }
  return value;
}, productCreateContract);
const fields = ["product_kind","billing_model","title","slug","description","price_cents","compare_at_price_cents","currency",
  "external_url","power_up","fulfillment_type","inventory_policy","delivery_method","payment_policy","requires_package","free_claim_limit","download_limit"];
export default defineTool({
  name:"validate_store_schema", title:"Validate a proposed product-create contract",
  description:"Merchant read-only. Checks the canonical product-create business contract, including free versus paid price, kind-specific fields, supported currency and capability atoms. Does not create a draft, verify stock or authorize publication. Use validate_tool_payload for the exact MCP argument wrapper.",
  inputSchema:{payload_json:z.string().max(16000)},
  outputSchema:{result:z.object({version:z.string(),contract:z.literal("product_create"),valid:z.boolean(),issues:z.array(z.object({code:z.string(),field:z.string().nullable()})).max(20),executed:z.literal(false),note:z.string()})},
  annotations:annotation,
  handler:({payload_json},ctx)=>readDeveloper(ctx,p=>{
    if(!visibleDefinition("store_create_product_draft",p))return null;
    return {version:docVersion,contract:"product_create",...checkSchemaPayload(payload_json,canonicalCreate,fields),executed:false,
      note:"Canonical create contract only. Validate transport arguments separately; media, uniqueness, stock, permissions, confirmations and persisted receipts must be verified by the owning operation."};
  }),
});