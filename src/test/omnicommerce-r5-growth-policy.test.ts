import {describe,it,expect,vi} from "vitest";
import {decideJourney,DEFAULT_JOURNEY_POLICY,type JourneyObservation} from "@/lib/free-to-paid-journey-policy";
import {commercialProductExclusion,commercialOfferPrice,commercialAvailability} from "@/lib/store-commercial-feed-policy";
import {evaluateArticleSkills} from "@/lib/article-skill-registry";
const policy={...DEFAULT_JOURNEY_POLICY,enabled:true};
const observation:JourneyObservation={accessReady:true,accountId:"account",reward:{id:"reward",userId:"account",freeOrderId:"free",issuedAt:"2026-11-01T01:00:00Z",expiresAt:"2026-11-22T01:00:00Z",state:"active",discountPercent:5,eligiblePaidPurchase:true},paidConversion:false,emailConsent:true,pushConsent:true,suppressed:false,permanentFailure:false,dailyContactCount:0,contacts:[],now:"2026-11-04T02:00:00Z"};
describe("free-to-paid decision boundary",()=>{
 it("defaults disabled and never assumes reward or consent",()=>{expect(decideJourney(DEFAULT_JOURNEY_POLICY,observation).reason).toBe("owner_paused");expect(decideJourney(policy,{...observation,reward:null}).state).toBe("wait");expect(decideJourney(policy,{...observation,emailConsent:null,pushConsent:null}).state).toBe("wait");});
 it("selects only one latest due stage and channel",()=>expect(decideJourney(policy,observation)).toMatchObject({state:"ready",day:3,channel:"email"}));
 it("stops on paid conversion, suppression, expiry and invalid account binding",()=>{expect(decideJourney(policy,{...observation,paidConversion:true}).reason).toBe("paid_conversion");expect(decideJourney(policy,{...observation,suppressed:true}).state).toBe("stop");expect(decideJourney(policy,{...observation,now:"2026-11-22T01:00:00Z"}).state).toBe("stop");expect(decideJourney(policy,{...observation,accountId:"another"}).state).toBe("wait");});
 it("fails closed on unknown frequency or prior ambiguous provider result",()=>{expect(decideJourney(policy,{...observation,dailyContactCount:null}).state).toBe("wait");expect(decideJourney(policy,{...observation,contacts:[{day:0,channel:"email",state:"ambiguous"}]}).reason).toBe("prior_delivery_unresolved");});
 it("enforces contact cap and MYT quiet hours",()=>{expect(decideJourney(policy,{...observation,now:"2026-11-10T02:00:00Z",contacts:[0,3,7].map(day=>({day,channel:"email",state:"accepted"}))}).reason).toBe("contact_cap");expect(decideJourney(policy,{...observation,now:"2026-11-04T15:00:00Z"})).toMatchObject({state:"wait",reason:"quiet_hours",nextAt:"2026-11-05T00:00:00.000Z"});});
 it("does not catch up an older stage after a later contact",()=>expect(decideJourney(policy,{...observation,contacts:[{day:3,channel:"email",state:"accepted"}]})).toMatchObject({state:"wait",reason:"scheduled"}));
});
describe("commercial-only feed eligibility",()=>{
 it("excludes free billing even with inconsistent paid price",()=>expect(commercialProductExclusion({billing_model:"free",price_cents:100,currency:"MYR"})).toMatch(/free product/));
 it("excludes zero base products and nonverified currency",()=>{expect(commercialProductExclusion({price_cents:0,currency:"MYR"})).toBeTruthy();expect(commercialProductExclusion({price_cents:200,currency:null})).toBeTruthy();});
 it("uses actual positive integer price and sellable stock only",()=>{expect(commercialOfferPrice(0,200,300)).toBeNull();expect(commercialOfferPrice(null,null,500)).toBe(500);expect(commercialAvailability(false,null)).toBeNull();expect(commercialAvailability(false,0)).toBe("out_of_stock");expect(commercialAvailability(true,null)).toBeNull();});
});
const product={id:"p",slug:"kit",title:"Kit",description:"A simple jersey for training.",thumb_url:"https://ilwirsports.app/kit.jpg"};
const body=Array.from({length:32},(_,i)=>"Training context "+i+" with helpful clear guidance for the reader to choose gear.").join("\n\n")+"\n\n[Product](/product/kit)";
const input={article:{title:"Kit guide",body_md:body,hero_url:product.thumb_url},product,articleVersion:"2026-11-01T01:00:00Z",sourceFingerprint:"a".repeat(64)};
describe("executable article skills",()=>{
 it("records deterministic gate but not a human or model verdict",()=>expect(evaluateArticleSkills(input)).toMatchObject({pass:true,independent_review:"not_performed"}));
 it("blocks unsupported claims, duplicate paragraphs and external links",()=>{expect(evaluateArticleSkills({...input,article:{...input.article,body_md:body+"\n\nWaterproof."}}).pass).toBe(false);expect(evaluateArticleSkills({...input,article:{...input.article,body_md:body+"\n\n"+body}}).pass).toBe(false);expect(evaluateArticleSkills({...input,article:{...input.article,body_md:body+"\n\n[Fake](https://example.test/p)"}}).pass).toBe(false);});
 it("binds receipts to the source and article version",()=>{expect(evaluateArticleSkills({...input,sourceFingerprint:"b".repeat(64)}).fingerprint).not.toBe(evaluateArticleSkills(input).fingerprint);expect(evaluateArticleSkills({...input,articleVersion:"2026-11-02T01:00:00Z"}).fingerprint).not.toBe(evaluateArticleSkills(input).fingerprint);});
});
