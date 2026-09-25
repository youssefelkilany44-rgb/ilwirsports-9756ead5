import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

it("restores the authored support message after a failed insert", () => {
  const source = readFileSync("src/components/support/SupportChat.tsx", "utf8");
  const failure = source.slice(
    source.indexOf("if (insErr) {"),
    source.indexOf("} else if (data) {"),
  );
  expect(failure).toContain("setText(body)");
  expect(failure).toContain("setError(insErr.message)");
});
