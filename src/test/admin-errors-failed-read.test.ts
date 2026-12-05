import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/routes/admin.errors.tsx", "utf8");

describe("admin client errors page never renders a failed read as zero", () => {
  it("shows a retryable alert for non-denied read failures", () => {
    expect(src).toContain('data-testid="client-errors-read-failed"');
    expect(src).toContain("The read failed, so the counts below are unknown, not zero.");
  });
  it("shows an em-dash instead of 0 in the totals when the read failed", () => {
    expect(src).toMatch(/value=\{error \? "—" : totals\.groups\}/);
  });
  it("distinguishes a failed list from an empty list", () => {
    expect(src).toContain("<EmptyOrFailed failed={!!error}");
    expect(src).toContain("The error list could not be read.");
    expect(src).toContain("Widen the date range to look further back.");
  });
});
