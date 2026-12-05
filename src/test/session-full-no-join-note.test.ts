import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("full / waitlisted session join-note guard", () => {
  it("does not show the 'you will join instantly' access note on a full session", () => {
    const src = readFileSync(join(__dirname, "../routes/sessions.$sessionId.tsx"), "utf8");
    const at = src.indexOf("getJoinStateCopy({");
    expect(at).toBeGreaterThan(0);
    const head = src.slice(Math.max(0, at - 600), at);
    expect(head).toContain("!(sessionIsFull && !isHost && !isJoinedPlayer) &&");
  });

  it("does not show the access note to a viewer already on the waitlist", () => {
    const src = readFileSync(join(__dirname, "../routes/sessions.$sessionId.tsx"), "utf8");
    const at = src.indexOf("getJoinStateCopy({");
    expect(at).toBeGreaterThan(0);
    const head = src.slice(Math.max(0, at - 600), at);
    expect(head).toContain('myPart?.status !== "waitlist" &&');
  });
});
