import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const streakSource = readFileSync(
  resolve(process.cwd(), "src/routes/api/public/hooks/streak-maintenance.ts"),
  "utf8",
);

describe("review-attendance streak policy", () => {
  it("keeps review_attendance out of the qualifying streak reasons", () => {
    const reasons =
      /const QUALIFYING_REASONS\s*=\s*\[([^\]]*)\]\s*as const/.exec(streakSource)?.[1] ?? "";

    expect(reasons).toContain('"session_attended"');
    expect(reasons).toContain('"session_hosted"');
    expect(reasons).not.toContain('"review_attendance"');
  });

  it("documents that review-attendance does not keep a streak by default", () => {
    expect(streakSource).toContain(
      "// review_attendance is excluded until the owner explicitly approves streak credit.",
    );
  });
});
