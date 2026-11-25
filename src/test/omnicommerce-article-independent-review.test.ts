import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { requestArticleEvidenceReview } from "@/lib/article-independent-review.server";

describe("separate evidence review provider boundary", () => {
  it("rejects oversized evidence before recording a provider start or making a request", async () => {
    const start = vi.fn();const request = vi.fn();
    await expect(requestArticleEvidenceReview({ body: "x".repeat(65000) }, "fixture", request, start)).rejects.toThrow("review_input_limit");
    expect(start).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled();
  });
  it("records one provider boundary, uses a fresh review prompt and retains measured token usage", async () => {
    const calls: string[] = [];
    const start = vi.fn(async () => { calls.push("start"); });
    const request = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls.push("request");
      const body = JSON.parse(String(init?.body));
      expect(body.messages).toHaveLength(2);
      expect(body.messages[0].content).toContain("fresh ILWIR editorial reviewer");
      expect(body.max_tokens).toBe(1000);
      expect(init?.redirect).toBe("error");
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ score: 95, critical: [], quality: [] }) } }], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } });
    });
    expect(await requestArticleEvidenceReview({ article: "A verified fact." }, "fixture", request, start)).toMatchObject({ score: 95, kind: "separate_model_review", usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30 } });
    expect(calls).toEqual(["start", "request"]);expect(start).toHaveBeenCalledOnce();
  });
  it("rejects truncated, out-of-range or invented verdict fields without an automatic second call", async () => {
    for (const [finish, verdict] of [
      ["length", { score: 95, critical: [], quality: [] }],
      ["stop", { score: 101, critical: [], quality: [] }],
      ["stop", { score: 95, critical: [], quality: [], selfApproved: true }],
    ] as const) {
      const request = vi.fn(async () => Response.json({ choices: [{ finish_reason: finish, message: { content: JSON.stringify(verdict) } }] }));
      await expect(requestArticleEvidenceReview({}, "fixture", request)).rejects.toThrow();
      expect(request).toHaveBeenCalledOnce();
    }
  });
});
