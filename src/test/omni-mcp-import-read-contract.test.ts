import { describe, expect, it, vi } from "vitest";
import { verifyImportDraftVariants } from "@/lib/import-draft.server";
import { projectImportRead,importReadSchema } from "@/lib/mcp/import-read-contract.server";
import type { ImportStatus } from "@/lib/mcp/import-status.server";
const id="11111111-1111-4111-8111-111111111111";
const row:ImportStatus={found:true,request_id:id,draft_id:id,draft_slug:"jersey",status:"archived",published:false,active:false,
 extraction:{provider:"shopee",extractor:"apify_actor",fetched_at:"2026-11-24T14:00:00.123456Z",supplier_price_cents:1000,extraction_confidence:0.8,needs_review:true,staged_image_urls:["https://example.invalid/private?token=PRIVATE_URL"],variant_claims:[{sku:"PRIVATE_SKU"}],source_url:"PRIVATE_URL",extraction_warnings:["PRIVATE_WARNING"],publish_blockers:["Set the ILWIR retail price — source cost","PRIVATE_BLOCKER"]},
 publish_blockers:["Set the ILWIR retail price — source cost","PRIVATE_BLOCKER"],variant_save_confirmed:false,replay_matches:null};
describe("import status narrow read contract",()=>{
 it("projects persisted facts without returning raw untrusted metadata",()=>{
  const r=projectImportRead(row);
  expect(importReadSchema.safeParse(r).success).toBe(true);
  expect(r).toMatchObject({found:true,status:"archived",published:false,active:false,import_metadata_present:true,recorded_blocker_count:2,publication_verified:false,extraction:{provider:"shopee",extractor:"apify_actor",supplier_price_cents:1000,fetched_at:"2026-11-24T14:00:00.123456Z",variant_claim_count:1,staged_image_count:1,warning_count:1},publish_blockers:["retail_price_review","other_review_required"]});
  expect(JSON.stringify(r)).not.toMatch(/PRIVATE_/);
 });
 it("does not guess missing or invalid extraction facts",()=>{
  const r=projectImportRead({...row,extraction:{provider:"PRIVATE_PROVIDER",extractor:"PRIVATE_EXTRACTOR",supplier_price_cents:-1,extraction_confidence:2,fetched_at:"2026-02-30T00:00:00Z",variant_claims:"bad"},publish_blockers:[]});
  expect(r.extraction).toMatchObject({provider:null,extractor:null,supplier_price_cents:null,extraction_confidence:null,fetched_at:null,variant_claim_count:null});
  expect(r.recorded_blocker_count).toBeNull();
  expect(JSON.stringify(r)).not.toMatch(/PRIVATE_/);
 });
 it("distinguishes an unrelated row from an import observation",()=>{
  const r=projectImportRead({...row,extraction:null,publish_blockers:[],variant_save_confirmed:null});
  expect(r).toMatchObject({found:true,import_metadata_present:false,extraction:null,recorded_blocker_count:null});
 });
 it("verifies the empty variant set against real query results and denies errors",async()=>{
  const q={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),order:vi.fn()};
  const db={from:vi.fn(()=>q)};
  q.order.mockResolvedValueOnce({data:[],error:null}).mockResolvedValueOnce({data:[{size:"M"}],error:null}).mockResolvedValueOnce({data:null,error:{message:"PRIVATE"}});
  expect(await verifyImportDraftVariants(db,id,[])).toBe(true);
  expect(await verifyImportDraftVariants(db,id,[])).toBe(false);
  expect(await verifyImportDraftVariants(db,id,[])).toBe(false);
  expect(q.eq).toHaveBeenCalledWith("product_id",id);
  expect(q.order).toHaveBeenCalledTimes(3);
  expect(await verifyImportDraftVariants(db,id,[[]])).toBe(false);
  expect(await verifyImportDraftVariants(db,id,[{}])).toBe(false);
  expect(q.order).toHaveBeenCalledTimes(3);
  const claim={size:"M",color:null,sku:null,gtin:null,mpn:null};
  const persisted={...claim,price_cents:null,stock:0,sort:0};
  q.order.mockResolvedValueOnce({data:[persisted],error:null}).mockResolvedValueOnce({data:[{size:"M",color:null,sku:null,gtin:null,price_cents:null,stock:0,sort:0}],error:null});
  expect(await verifyImportDraftVariants(db,id,[claim])).toBe(true);
  expect(await verifyImportDraftVariants(db,id,[claim])).toBe(false);
 });
});