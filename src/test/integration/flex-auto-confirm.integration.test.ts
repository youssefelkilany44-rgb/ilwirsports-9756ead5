import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(process.cwd(), "src/lib/flex-leagues.functions.ts"), "utf8");

function functionBody(name: string): string {
  const start = source.indexOf(`export async function ${name}`);
  expect(start, `missing ${name}`).toBeGreaterThan(-1);
  const after = source.slice(start);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("flex result auto-confirmation at the 48-hour boundary", () => {
  const autoConfirm = functionBody("runAutoConfirmStaleFlexResults");

  it("selects only pending confirmations older than exactly 48 hours", () => {
    expect(autoConfirm).toContain("48 * 60 * 60 * 1000");
    expect(autoConfirm).toContain('.eq("status", "pending_confirm")');
    expect(autoConfirm).toContain('.lt("reported_at", cutoff)');
  });

  it("finalizes the result and its parent match in the same runner", () => {
    expect(autoConfirm).toContain('.update({ status: "auto_confirmed", confirmed_at: new Date().toISOString() })');
    expect(autoConfirm).toMatch(
      /from\("flex_matches"\)[\s\S]*\.update\(\{ status: "confirmed" \}\)[\s\S]*\.eq\("id", \(r as any\)\.match_id\)/,
    );
  });
});
