/**
 * DM newest-message pagination regression tests.
 *
 * The DM thread must show the NEWEST messages. The old code fetched
 * .order("created_at", { ascending: true }).limit(200) which truncated the
 * newest messages in long threads. The fix fetches newest 50 then reverses
 * for display order.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("dm.$userId.tsx — pagination order", () => {
  const src = readFileSync("src/routes/dm.$userId.tsx", "utf8");

  it("fetches newest messages first (descending order)", () => {
    expect(src).toMatch(/\.order\("created_at",\s*\{\s*ascending:\s*false\s*\}\)/);
  });

  it("limits to 50 messages (not 200 ascending)", () => {
    expect(src).toContain(".limit(50)");
  });

  it("reverses for display order (oldest at top)", () => {
    expect(src).toContain(".reverse()");
  });

  it("NEGATIVE: does NOT use ascending order with limit(200)", () => {
    expect(src).not.toMatch(/ascending:\s*true[^}]*\}\)[^;]*\.limit\(200\)/);
  });
});
