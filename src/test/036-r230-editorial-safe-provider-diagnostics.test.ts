// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  editorialGatewayFailureDiagnostics, parseEditorialGatewayCompletion,
} from "@/lib/article-editorial-gateway-response";
import { editorialProviderShouldPause } from "@/lib/article-editorial-provider-backoff";

const completion = (content: unknown, finish_reason: unknown = "stop") =>
  ({ choices: [{ finish_reason, message: { content } }] });
const valid = {
  excerpt: "A complete educational overview.",
  seo_title: "Planning an example social game",
  meta_description: "A practical imaginary match planner with no local attendance claims.",
  body_md: "## Preparation\n\nA complete Markdown paragraph with illustrative examples.",
  faq: [{ q: "What to confirm?", a: "Ask the actual host." }],
};
const server = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");

describe("Spec036 R230 — provider failure receipts: diagnostic, never article text", () => {
  it("returns only fixed categorical labels for broken JSON, not model content", () => {
    const raw = '{"body_md":"PRIVATE_PROMPT_DO_NOT_LOG' + " x".repeat(600);
    const receipt = editorialGatewayFailureDiagnostics(completion(raw));
    expect(receipt).toMatch(/^shape=invalid_json;finish=stop;size=medium;/);
    expect(receipt).toContain("open=object;close=other");
    expect(receipt).not.toContain("PRIVATE_PROMPT");
    expect(receipt.length).toBeLessThan(180);
    expect(() => parseEditorialGatewayCompletion(completion(raw))).toThrow("editorial_response_invalid_json");
  });
  it("isolates missing known schema fields without any arbitrary keys or text", () => {
    const response = completion(JSON.stringify({
      ...valid, seo_title: null, faq: [{ q: "PRIVATE_QUESTION", a: null }],
      injectedApiKey: "SK_LIVE_PRIVATE_STRING",
    }));
    const receipt = editorialGatewayFailureDiagnostics(response);
    expect(receipt).toContain("shape=schema_invalid;fields=seo_title,faq");
    expect(receipt).not.toContain("PRIVATE");
    expect(receipt).not.toContain("SK_LIVE");
    expect(() => parseEditorialGatewayCompletion(response)).toThrow("editorial_response_schema_invalid");
  });
  it("handles absent, fenced, non-string, non-object, truncated and oversized input without raw data", () => {
    expect(editorialGatewayFailureDiagnostics({})).toBe("shape=missing_choices");
    expect(editorialGatewayFailureDiagnostics(completion(["secret"]))).toContain("shape=non_string_content");
    expect(editorialGatewayFailureDiagnostics(completion("[]"))).toContain("shape=non_object_json");
    const fenced = editorialGatewayFailureDiagnostics(completion("```json\n"+JSON.stringify(valid)+"\n```"));
    expect(fenced).toContain("shape=schema_valid");
    expect(fenced).toContain("fence=yes");
    expect(editorialGatewayFailureDiagnostics(completion(JSON.stringify(valid),"MAX_TOKENS"))).toContain("finish=length");
    const huge = editorialGatewayFailureDiagnostics(completion("SECRET_VALUE".repeat(13_000)));
    expect(huge).toContain("shape=oversized");
    expect(huge).not.toContain("SECRET_VALUE");
  });
  it("keeps the original code for the provider backoff even with diagnosis appended", () => {
    const at = new Date();
    const receipts = [
      { status: "failed", detail: "editorial_response_invalid_json;shape=invalid_json;finish=stop",
        claimed_at: at.toISOString() },
      { status: "failed", detail: "editorial_response_schema_invalid;shape=schema_invalid;fields=faq",
        claimed_at: new Date(at.getTime()-60_000).toISOString() },
    ];
    expect(editorialProviderShouldPause(receipts,at)).toBe(true);
  });
  it("does not retry AI, bypass strict parse/quality/CAS, spend more or touch manual draft", () => {
    expect(server).toContain("editorialGatewayFailureDiagnostics(payload)");
    expect(server).toContain('await finish("failed", (code + ";" + diagnosis).slice(0, 400));');
    expect(server).toContain("parseEditorialGatewayCompletion(payload)");
    expect(server).toContain("editorialGuideGate(candidate, generated)");
    expect(server).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(server).toContain('response_format: { type: "json_object" }');
    expect(server.match(/await providerFetch\(/g)).toHaveLength(1);
    expect(server).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
  });
});
