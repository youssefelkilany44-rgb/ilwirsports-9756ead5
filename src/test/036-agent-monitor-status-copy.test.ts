import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ui = readFileSync(resolve(process.cwd(), "src/routes/admin.article-agent.tsx"), "utf8");
const query = readFileSync(resolve(process.cwd(), "src/lib/article-agent-status.functions.ts"), "utf8");

describe("Spec 036 A38/A39: read-only monitoring refresh contract", () => {
  it("tells staff exactly which saved data are read and returned", () => {
    expect(ui).toContain('aria-label="Monitoring refresh explanation"');
    expect(ui).toContain("Input:");
    expect(ui).toContain("Output:");
    expect(ui).toContain("Not triggered:");
    expect(ui).toContain("a fresh Google inspection, sitemap submission, page indexing request");
    expect(ui).toContain("every 90 seconds while open");
  });
  it("refresh button only re-reads the authenticated status server function", () => {
    expect(ui).toContain('onClick={() => void query.refetch()}');
    expect(ui).toContain('aria-label="Reload saved article publisher and Google inspection results"');
    expect(ui).toContain('refetchInterval: 90_000');
    expect(ui).toContain("aria-busy={query.isFetching}");
    expect(query).toContain('createServerFn({ method: "GET" })');
    expect(query).toContain("requireSupabaseAuth");
    expect(query).toContain("await assertAdmin(");
    expect(ui).not.toContain("urlNotifications:publish");
  });
  it("labels sample indexing verdicts without claiming all pages are indexed", () => {
    expect(ui).toContain("Google-reported PASS");
    expect(ui).toContain("not confirmed");
    expect(ui).toContain("not all eligible URLs or all indexed pages");
    expect(ui).toContain('item.verdict === "PASS"');
    expect(ui).toContain('timeZone: "Asia/Kuala_Lumpur"');
    expect(ui).toContain("It excludes private/auth/admin pages and QA session probes.");
  });
  it("distinguishes fetch timestamp from last actual Google inspection", () => {
    expect(ui).toContain("Saved data checked");
    expect(ui).toContain("Last stored Google inspection");
    expect(ui).toContain("data.checkedAt");
    expect(ui).toContain("latestInspection");
    expect(query).toContain("checkedAt: new Date().toISOString()");
    expect(query).toContain("indexObservations:");
  });
});
