import { describe, expect, it } from "vitest";
import { decideJourney, DEFAULT_JOURNEY_POLICY, type JourneyObservation } from "@/lib/free-to-paid-journey-policy";
const p = { ...DEFAULT_JOURNEY_POLICY, enabled: true };
const o: JourneyObservation = { accessReady:true, accountId:"account", reward:{id:"grant",userId:"account",freeOrderId:"free",issuedAt:"2026-11-01T01:00:00Z",expiresAt:"2027-01-01T01:00:00Z",state:"active",discountPercent:5,eligiblePaidPurchase:true},paidConversion:false,emailConsent:true,pushConsent:true,suppressed:false,permanentFailure:false,dailyContactCount:0,contacts:[],now:"2026-11-04T02:00:00Z" };
describe("reward journey access and immutable window", () => {
 it("requires verified access before any promotional preview", () => { for(const accessReady of [false,null]) expect(decideJourney(p,{...o,accessReady})).toMatchObject({state:"wait",reason:"access_not_verified"}); });
 it("ends at 21 days even if commerce permits a longer reward validity", () => expect(decideJourney(p,{...o,now:"2026-11-22T01:00:00Z"})).toMatchObject({state:"stop",reason:"journey_window_elapsed"}));
 it("does not restart on additional download observations", () => { const repeated={...o,now:"2026-12-01T02:00:00Z"};expect(decideJourney(p,repeated).state).toBe("stop");expect(decideJourney(p,repeated).state).toBe("stop"); });
 it("rejects duplicated or future contact history", () => {
  expect(decideJourney(p,{...o,contacts:[{day:7,channel:"email",state:"accepted"}]}).reason).toBe("contact_history_unverified");
  expect(decideJourney(p,{...o,contacts:[{day:0,channel:"email",state:"accepted"},{day:0,channel:"push",state:"accepted"}]}).reason).toBe("contact_history_unverified");
 });
 it("stops on explicit suppression, permanent failure, conversion and exhausted contacts", () => {
  for(const patch of [{suppressed:true},{permanentFailure:true},{paidConversion:true}])expect(decideJourney(p,{...o,...patch}).state).toBe("stop");
  expect(decideJourney(p,{...o,now:"2026-11-10T02:00:00Z",contacts:[0,3,7].map(day=>({day,channel:"email",state:"accepted"}))}).reason).toBe("contact_cap");
 });
});
