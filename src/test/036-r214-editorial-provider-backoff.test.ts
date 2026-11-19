// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { editorialProviderShouldPause, type EditorialRunReceipt } from "@/lib/article-editorial-provider-backoff";

const now = new Date("2026-11-19T09:00:00Z");
const receipt = (status: string, detail: string, hoursAgo: number): EditorialRunReceipt => ({
  status, detail, claimed_at: new Date(now.getTime() - hoursAgo * 3600000).toISOString(),
});
const worker = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");

describe("Spec036 R214 editorial provider spend circuit breaker", () => {
  it("pauses only after two consecutive fresh provider errors", () => {
    expect(editorialProviderShouldPause([receipt("failed", "Editorial response invalid JSON", .4)], now)).toBe(false);
    expect(editorialProviderShouldPause([
      receipt("failed", "Editorial response invalid JSON", .4),
      receipt("failed", "The operation was aborted due to timeout", 1.4),
    ], now)).toBe(true);
    expect(editorialProviderShouldPause([
      receipt("failed", "editorial_response_schema_invalid", 1.4),
      receipt("failed", "editorial_gateway_http_429", .4),
    ], now)).toBe(true);
  });
  it("completed or quality-skipped attempts interrupt a provider failure streak", () => {
    expect(editorialProviderShouldPause([
      receipt("failed", "editorial_response_invalid_json", .2),
      receipt("skipped", "cms_readiness_below_80", .8),
      receipt("failed", "timeout", 1.2),
    ], now)).toBe(false);
    expect(editorialProviderShouldPause([
      receipt("completed", "published", .2),
      receipt("failed", "timeout", .8),
      receipt("failed", "invalid JSON", 1.2),
    ], now)).toBe(false);
  });
  it("provider failures expire after three hours without manual reset", () => {
    expect(editorialProviderShouldPause([
      receipt("failed", "timeout", 2.8),
      receipt("failed", "timeout", 3.3),
    ], now)).toBe(false);
    expect(editorialProviderShouldPause([
      receipt("failed", "timeout", 4.2),
      receipt("failed", "timeout", 5.8),
    ], now)).toBe(false);
  });
  it("does not penalize ordinary quality blocks, CMS errors or non-provider failures", () => {
    expect(editorialProviderShouldPause([
      receipt("failed", "editorial_draft_changed_before_publish", .3),
      receipt("failed", "timeout", 1.2),
    ], now)).toBe(false);
    expect(editorialProviderShouldPause([
      receipt("skipped", "faq_not_useful", .3),
      receipt("skipped", "too_few_useful_sections", .8),
    ], now)).toBe(false);
  });
  it("sorts receipts and excludes future/incomplete timestamps", () => {
    expect(editorialProviderShouldPause([
      receipt("failed", "timeout", 1.1),
      receipt("completed", "published", .3),
      receipt("failed", "timeout", .9),
    ], now)).toBe(false);
    expect(editorialProviderShouldPause([
      { status: "failed", detail: "timeout", claimed_at: null },
      receipt("failed", "timeout", .3),
    ], now)).toBe(false);
  });
  it("reads durable provider outcomes BEFORE making a new paid claim", () => {
    const read = worker.indexOf('.select("status,detail,claimed_at")');
    const claim = worker.indexOf('const claim = await claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(read).toBeGreaterThan(0);
    expect(claim).toBeGreaterThan(read);
    expect(worker).toContain('editorialProviderShouldPause((recentProviderRuns ?? [])');
    expect(worker).toContain('"editorial_provider_recent_failure_backoff"');
    expect(worker).toContain('"editorial_provider_health_unavailable"');
    expect(worker).toContain('parseEditorialGatewayCompletion(payload)');
    expect(worker).toContain('score < 80');
    expect(worker).not.toContain('from("articles").upsert(');
  });
});
