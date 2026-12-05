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
  it("shows the code WITH paid-product photos and a text-only power-up mention",()=>{
    const showcase={featured:[{name:"ILWIR Obsidian Energy",slug:"ilwir-obsidian-energy",imageUrl:"https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png",alt:"Signal Jersey"}],powerUpNames:["Momentum — 2× XP · 24 Hours"]};
    const html=renderToStaticMarkup(<OrderReceipt orderId={orderId} totalFormatted="RM0.00" freeClaim freeClaimReward={reward} freeClaimRewardShowcase={showcase} hasDigitalItems needsShipping={false}/>);
    expect(html).toContain(reward.code);
    expect(html).toContain("https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png");
    expect(html).toContain("ILWIR Obsidian Energy");
    expect(html).toContain("/product/ilwir-obsidian-energy");
    expect(html).toContain("XP power-ups: Momentum");
  });
  it("renders no showcase block when the showcase is empty",()=>{
    const html=renderToStaticMarkup(<OrderReceipt orderId={orderId} totalFormatted="RM0.00" freeClaim freeClaimReward={reward} freeClaimRewardShowcase={{featured:[],powerUpNames:[]}} hasDigitalItems needsShipping={false}/>);
    expect(html).toContain(reward.code);
    expect(html).not.toContain("Use it on the latest drop");
    expect(html).not.toContain("XP power-ups");
  });
});
