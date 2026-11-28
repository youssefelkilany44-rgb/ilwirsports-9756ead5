import {describe,it,expect} from "vitest";
import {validateStoreReceiptScan} from "@/lib/duitnow-ocr.server";
const receipt={completed_transfer:true,amount_cents:3325,currency:"MYR",receiver_name:"Fixture merchant",txn_id:"ABC12345678",bank_or_app:"Fixture bank",confidence:0.95,looks_ai_generated:false,tamper_suspected:false};
describe("R114 receipt-content gate",()=>{
 it("accepts an accurately extracted completed transfer for review, not approval",()=>{expect(validateStoreReceiptScan(receipt,3325,"MYR")).toEqual({ok:true});});
 it.each([{}, {...receipt,completed_transfer:false}, {...receipt,completed_transfer:"true"}, {...receipt,txn_id:null}, {...receipt,receiver_name:" "}, {...receipt,bank_or_app:null}, {...receipt,confidence:0.3},{...receipt,confidence:"0.99"},{...receipt,looks_ai_generated:true},{...receipt,tamper_suspected:true}])("rejects non-receipt, missing or suspicious evidence %j",(bad)=>{expect(validateStoreReceiptScan(bad,3325,"MYR").ok).toBe(false);});
 it.each([{...receipt,amount_cents:3500},{...receipt,amount_cents:"3325"},{...receipt,currency:"SGD"},{...receipt,currency:null}])("rejects mismatched or invalid money %j",bad=>{expect(validateStoreReceiptScan(bad,3325,"MYR").ok).toBe(false);});
});


it("checks the configured Live recipient rather than any arbitrary recipient",()=>{
 expect(validateStoreReceiptScan(receipt,3325,"MYR","Fixture Merchant")).toEqual({ok:true});
 expect(validateStoreReceiptScan(receipt,3325,"MYR","Different merchant")).toEqual({ok:false,reason:"receipt_recipient_mismatch"});
});
