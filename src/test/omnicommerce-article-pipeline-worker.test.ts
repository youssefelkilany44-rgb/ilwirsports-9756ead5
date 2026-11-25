import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/article-autopilot.server", () => ({ runAutopilotTick: mocks.run }));
import { runArticlePipelineTick } from "@/lib/article-pipeline.server";
import { DEFAULT_ARTICLE_PIPELINE_POLICY } from "@/lib/article-pipeline-policy";

const env = {
  ILWIR_ARTICLE_PIPELINE_ENABLED: "1",
  ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
  ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
};
const lease = "00000000-0000-4000-8000-000000000001";
function database() {
  return {
    rpc: vi.fn(async (name: string) => ({
      error: null,
      data:
        name === "omni_article_pipeline_claim"
          ? {
              policy: DEFAULT_ARTICLE_PIPELINE_POLICY,
              stage: "review",
              generationKind: "product",
              turn: 2,
              lease,
            }
          : name === "omni_article_pipeline_finish"
            ? true
            : null,
    })),
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.run.mockResolvedValue({ budget: "review_stage_completed" });
});
describe("one leased staged request", () => {
  it("never enters the legacy worker when required source/review gates are off", async () => {
    const db = database();
    expect(
      await runArticlePipelineTick(db as never, {
        ...env,
        ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "0",
      }),
    ).toMatchObject({ pipeline: "blocked" });
    expect(mocks.run).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("leaves simultaneous/disabled ticks idle without a provider or publication claim", async () => {
    const db = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    expect(await runArticlePipelineTick(db as never, env)).toEqual({
      pipeline: "busy_or_disabled",
    });
    expect(mocks.run).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("passes the current policy and bounded deadline through the existing worker and reconciles on completion", async () => {
    const db = database();
    const started = Date.now();
    expect(await runArticlePipelineTick(db as never, env)).toMatchObject({
      pipeline: "ran",
      stage: "review",
      publicationDay: null,
    });
    expect(mocks.run).toHaveBeenCalledWith(
      db,
      env,
      expect.objectContaining({ lease, stage: "review", policy: DEFAULT_ARTICLE_PIPELINE_POLICY }),
    );
    const work = mocks.run.mock.calls[0][2];
    expect(work.deadline).toBeGreaterThanOrEqual(started + 90000);
    expect(db.rpc).toHaveBeenCalledWith("omni_article_pipeline_finish", {
      p_lease: lease,
      p_outcome: "completed",
      p_diagnostics: { stage: "review", budget: "review_stage_completed" },
    });
    expect(
      db.rpc.mock.calls.findIndex(([name]) => name === "omni_article_pipeline_finish"),
    ).toBeLessThan(
      db.rpc.mock.calls.findIndex(([name]) => name === "omni_article_publication_day"),
    );
  });
  it("writes a failed completion receipt even when the worker throws", async () => {
    const db = database();
    mocks.run.mockRejectedValue(new Error("source unavailable"));
    await expect(runArticlePipelineTick(db as never, env)).rejects.toThrow("source unavailable");
    expect(db.rpc).toHaveBeenLastCalledWith("omni_article_pipeline_finish", {
      p_lease: lease,
      p_outcome: "failed",
      p_diagnostics: { stage: "review", budget: "worker_failed" },
    });
  });
  it("does not report success when completion receipt persistence fails", async () => {
    const db = database();
    const original = db.rpc.getMockImplementation()!;
    db.rpc.mockImplementation(async (name) =>
      name === "omni_article_pipeline_finish"
        ? ({ data: null, error: { message: "unavailable" } } as never)
        : original(name),
    );
    await expect(runArticlePipelineTick(db as never, env)).rejects.toThrow(
      "completion_receipt_unavailable",
    );
  });
});
