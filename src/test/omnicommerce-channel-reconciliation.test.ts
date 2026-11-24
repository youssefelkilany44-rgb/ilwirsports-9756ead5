import {describe,it,expect} from "vitest";
import {parseFeedPrice,previewMerchantProductInput,reconcileChannelSnapshot} from "@/lib/store-channel-reconciliation.server";
import type {FeedItem} from "@/lib/store-feed.server";
const item:FeedItem={id:"offer-1",itemGroupId:"group",title:"Kit",description:"Actual kit",link:"https://ilwirsports.app/product/kit",imageLink:"https://example.com/kit.jpg",additionalImages:[],availability:"in_stock",price:"79.05 MYR",condition:"new",brand:"ILWIR"};
describe("channel reconciliation",()=>{
 it("converts cents to exact Merchant micros",()=>expect(parseFeedPrice("79.05 MYR")).toEqual({cents:7905,currency:"MYR",micros:"79050000"}));
 it("rejects malformed and zero price",()=>{expect(parseFeedPrice("79.005 MYR")).toBeNull();expect(parseFeedPrice("0.00 MYR")).toBeNull();});
 it("generates local Google ProductInput without a submission receipt",()=>expect(previewMerchantProductInput(item,"MY","en")).toMatchObject({offerId:"offer-1",productAttributes:{availability:"IN_STOCK",price:{amountMicros:"79050000",currencyCode:"MYR"}}}));
 it("rejects oversized offer and off-origin product URL",()=>{expect(previewMerchantProductInput({...item,id:"a".repeat(51)},"MY","en")).toBeNull();expect(previewMerchantProductInput({...item,link:"https://other.test/p"},"MY","en")).toBeNull();});
 it("does not equate currencies or absent mappings",()=>{const r=reconcileChannelSnapshot([item],[{offer_id:"remote-1",local_offer_id:"offer-1",price:"79.05 USD",availability:"out_of_stock"},{offer_id:"remote-2",local_offer_id:"missing",price:"1.00 MYR",availability:"in_stock"}]);expect(r.rows[0]).toMatchObject({price_state:"currency_mismatch",availability_state:"mismatch"});expect(r.rows[1]).toMatchObject({price_state:"unavailable",availability_state:"unavailable"});});
 it("rejects duplicate mappings instead of silently matching",()=>{const row={offer_id:"r",local_offer_id:"offer-1",price:"79.05 MYR",availability:"in_stock" as const};expect(()=>reconcileChannelSnapshot([item],[row,row])).toThrow("duplicate_snapshot_mapping");});
});
