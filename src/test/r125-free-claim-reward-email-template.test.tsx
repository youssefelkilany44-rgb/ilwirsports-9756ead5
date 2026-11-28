import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,it,expect } from "vitest";
import OrderReceipt from "@/lib/email-templates/order-receipt";
const orderId="11111111-1111-4111-8111-111111111111";
const reward={percent:5 as const,code:"IFR-55555555555545558555555555555555",expires_at:"2026-12-29T00:00:00Z"};
describe("R125 free claim receipt copy",()=>{
  it("renders real issued terms, no payment and the library action",()=>{
    const html=renderToStaticMarkup(<OrderReceipt orderId={orderId} totalFormatted="RM0.00" freeClaim freeClaimReward={reward} hasDigitalItems needsShipping={false}/>);
    expect(html).toContain("Free claim confirmed");
    expect(html).toContain("No payment was charged.");
    expect(html).toContain(reward.code);
    expect(html).toContain("first eligible paid purchase");
    expect(html).toContain("MYT");
    expect(html).toContain("View my reward");
    expect(html).not.toContain("We'll ship it soon");
  });
  it("does not advertise an account discount to a guest or on a paid receipt",()=>{
    for(const props of [{freeClaim:true,isGuest:true,accountCreated:false},{freeClaim:false,isGuest:false}]){
      const html=renderToStaticMarkup(<OrderReceipt orderId={orderId} {...props} freeClaimReward={reward}/>);
      expect(html).not.toContain(reward.code);
      expect(html).not.toContain("View my reward");
    }
  });
});
