// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseEditorialGatewayCompletion } from "@/lib/article-editorial-gateway-response";

const worker = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
const policy = readFileSync("src/lib/article-editorial-autopilot-policy.ts", "utf8");
const parser = readFileSync("src/lib/article-editorial-gateway-response.ts", "utf8");

describe("Spec036 R225: reliable one-call Lovable gateway editorial JSON contract", () => {
  it("makes the existing json_object output constraints explicit without changing approved article quality",()=>{
    expect(worker).toContain("Write roughly 1200–1450 original");
    expect(worker).toContain("Respond STRICT JSON");
    expect(worker).toContain("Return exactly ONE valid JSON object");
    expect(worker).toContain("escape every interior quotation mark, backslash and newline");
    expect(worker).toContain("Do not put literal line breaks inside JSON strings");
    expect(worker).toContain("use trailing commas, code fences or commentary around the JSON object");
    expect(worker).toContain("Produce the full Markdown article only inside the JSON body_md string");
    expect(worker).toContain("at least SEVEN distinct, substantive ## sections");
    expect(worker).toContain("4–6 helpful FAQ");
    expect(worker).toContain("verified sport/city hub");
  });
  it("does not raise budget or spend, retry automatically or change its provider/provenance",()=>{
    expect(worker).toContain("temperature: 0.25");
    expect(worker).toContain('model: "google/gemini-2.5-flash"');
    expect(worker).toContain('response_format: { type: "json_object" }');
    expect(worker).toContain("max_tokens: 8000");
    expect(worker).toContain("AbortSignal.timeout(65_000)");
    expect(worker).toContain("if (value === undefined) return 5");
    expect(worker).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(worker.match(/await providerFetch\(/g)).toHaveLength(1);
    expect(worker).toContain('editorialProviderShouldPause(');
    expect(worker).toContain('readEditorialPublicSessionEvidence(db, candidate.sport)');
  });
  it("retains strict parse failure, manual ownership and CMS publish CAS gates",()=>{
    expect(worker).toContain("parseEditorialGatewayCompletion(payload)");
    expect(parser).toContain("editorial_response_invalid_json");
    expect(parser).toContain("editorial_output_truncated");
    expect(parser).toContain("editorial_response_schema_invalid");
    expect(worker).toContain("manual_lock: false");
    expect(worker).toContain("status: \"draft\"");
    expect(worker).toContain("status: \"published\"");
    expect(worker).toContain(".eq(\"status\", \"draft\").eq(\"updated_at\", saved.updated_at)");
    expect(worker).toContain("score < 80");
    expect(worker).not.toContain('from("articles").upsert(');
    expect(policy).toContain("guide_depth_outside_1100_2400");
  });
  it("rejects invalid model output instead of repairing or silently publishing it",()=>{
    expect(() => parseEditorialGatewayCompletion({
      choices:[{finish_reason:"stop",message:{content:'{"body_md":"unfinished',}}]
    })).toThrow("editorial_response_invalid_json");
    expect(() => parseEditorialGatewayCompletion({
      choices:[{finish_reason:"length",message:{content:'{"body_md":"incomplete"}'}}]
    })).toThrow("editorial_output_truncated");
    expect(parser).not.toContain("JSON5");
    expect(parser).not.toContain("jsonrepair");
  });
});
