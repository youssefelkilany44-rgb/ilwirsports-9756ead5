import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  editorialGuideGate, EDITORIAL_TOPICS, guideWordCount, type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";
import { parseEditorialGatewayCompletion } from "@/lib/article-editorial-gateway-response";

const server=readFileSync("src/lib/article-editorial-autopilot.server.ts","utf8");
const policy=readFileSync("src/lib/article-editorial-autopilot-policy.ts","utf8");
const ready: GeneratedGuide = {
  excerpt: "Useful original social futsal guidance without invented venue facts.",
  seo_title: "Prepare a social futsal match responsibly",
  meta_description: "Plan a respectful futsal game with original, hypothetical examples, a practical checklist and verified links.",
  body_md: "[Find sessions](/sessions) [Browse clubs](/clubs) [Verified futsal hub](/futsal-kuala-lumpur)",
  faq: Array.from({length:4},(_,i)=>({
    q:"What should an organizer confirm for case "+i+"?",
    a:"Ask the real organizer for their exact format and local expectations; this illustration is not a claim about any booked venue.",
  })),
};
function completion(content: string, finish_reason: string | null = "stop") {
  return { choices:[{ finish_reason, message:{content}}] };
}
function mediumGuide(): GeneratedGuide {
  const sections=Array.from({length:7},(_,i)=>[
    "## Practical step "+(i+1)+" — choices and trade-offs",
    ...Array.from({length:4},(_,j)=>(
      "Hypothetical example "+(i+1)+"-"+(j+1)+": "+
      "Imagine a community match with several possible participant roles and flexible arrival arrangements. "+
      "The organizer can announce expectations early, ask for consent to a rotation plan, compare trade-offs in rest and participation, "+
      "and use a checklist to confirm decisions. This is fictional, not a statement about actual venue availability. "+
      "Players can request an adjustment respectfully before the match starts."
    )),
  ].join("\n\n"));
  return {...ready,body_md:[ready.body_md,...sections].join("\n\n")};
}
describe("Spec036 R209 safe structured editorial generation",()=>{
  it("accepts complete gateway JSON without repairing any original prose",()=>{
    const out=parseEditorialGatewayCompletion(completion(JSON.stringify(ready)));
    expect(out).toEqual(ready);
  });
  it("ignores model-authored publication commands, ownership and source overrides",()=>{
    const payload = {...ready,slug:"attacker-selected",status:"published",author:"External",sources:["https://example.invalid"],metadata:{manual_lock:false}};
    const parsed=parseEditorialGatewayCompletion(completion(JSON.stringify(payload)));
    expect(parsed).toEqual(ready);
    expect("slug" in parsed).toBe(false);
    expect("status" in parsed).toBe(false);
    expect("sources" in parsed).toBe(false);
  });
  it("unwraps only a complete JSON code-fence, not a fragment or explanation",()=>{
    expect(parseEditorialGatewayCompletion(completion("\uFEFF```json\n"+JSON.stringify(ready)+"\n```"))).toEqual(ready);
    // Owner change 2026-12-11: commentary around one complete object is tolerated; a fragment is still rejected.
    expect(parseEditorialGatewayCompletion(completion("Explanation: "+JSON.stringify(ready)))).toEqual(ready);
    expect(()=>parseEditorialGatewayCompletion(completion("Explanation: "+JSON.stringify(ready).slice(0,-1)))).toThrow("editorial_response_invalid_json");
  });
  it("rejects provider truncation *before* trying to parse potentially valid partial content",()=>{
    expect(()=>parseEditorialGatewayCompletion(completion(JSON.stringify(ready),"length"))).toThrow("editorial_output_truncated");
    expect(()=>parseEditorialGatewayCompletion(completion(JSON.stringify(ready),"content_filter"))).toThrow("editorial_finish_reason_content_filter");
    expect(()=>parseEditorialGatewayCompletion(completion("{\"body_md\":", "stop"))).toThrow("editorial_response_invalid_json");
  });
  it("rejects non-object, missing body and malformed FAQ entries before the CMS insert",()=>{
    expect(()=>parseEditorialGatewayCompletion(completion('[]'))).toThrow("editorial_response_schema_invalid");
    expect(()=>parseEditorialGatewayCompletion(completion(JSON.stringify({...ready,body_md:null})))).toThrow("editorial_response_schema_invalid");
    expect(()=>parseEditorialGatewayCompletion(completion(JSON.stringify({...ready,faq:[null]})))).toThrow("editorial_response_schema_invalid");
    expect(()=>parseEditorialGatewayCompletion(completion(JSON.stringify({...ready,faq:[{q:"ok",a:4}]})))).toThrow("editorial_response_schema_invalid");
  });
  it("bounds invalid provider responses and rejects an incomplete choice envelope",()=>{
    expect(()=>parseEditorialGatewayCompletion({choices:[]})).toThrow("editorial_response_empty");
    expect(()=>parseEditorialGatewayCompletion(completion("x".repeat(135_001)))).toThrow("editorial_response_oversized");
  });
  it("a substantial 1400–1800 word guide can pass without padding to 2600",()=>{
    const candidate=mediumGuide();
    const words=guideWordCount(candidate.body_md);
    expect(words).toBeGreaterThanOrEqual(1400);
    expect(words).toBeLessThan(1800);
    expect(editorialGuideGate(EDITORIAL_TOPICS[0],candidate)).toEqual([]);
    expect(editorialGuideGate(EDITORIAL_TOPICS[0],{...candidate,body_md:"Generic filler."}))
      .toContain("guide_depth_outside_1100_2400");
  });
  it("worker preserves all original spending/manual-CAS controls and only parses a complete response",()=>{
    expect(server).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(server).toContain("parseEditorialGatewayCompletion(payload)");
    expect(server).toContain("Respond STRICT JSON");
    expect(server).toContain("1200–1450");
    expect(server).toContain("max_tokens: 8000");
    expect(server).toContain('response_format: { type: "json_object" }');
    expect(server).toContain('score < 80');
    expect(server).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
    expect(server).not.toContain('from("articles").upsert(');
    expect(policy).toContain("guide_depth_outside_1100_2400");
  });
});