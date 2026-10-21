/**
 * 022 / lane SE / T022 — a private session must not get a dead /join link (PD D5-F1).
 *
 * /join/<slug> refuses a private session with "This invite has expired" and the
 * slug view 404s, yet the host tool handed the host that exact link to share.
 * Only a public session has a public join surface.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync("src/lib/session-host-ops.server.ts", "utf8");

describe("share_link respects visibility", () => {
  it("gates the /join link on visibility being public", () => {
    const line = src.split("\n").find((l) => l.includes("ilwirsports.app/join/"));
    expect(line, "the share_link builder must exist").toBeTruthy();
    const block = src.slice(src.indexOf("share_link:"), src.indexOf("share_link:") + 400);
    expect(block).toMatch(/visibility\s*\?\?\s*"public"\)\s*===\s*"public"/);
  });

  it("keeps a usable fallback for a non-public session", () => {
    const block = src.slice(src.indexOf("share_link:"), src.indexOf("share_link:") + 400);
    expect(block).toMatch(/ilwirsports\.app\/sessions\//);
  });

  it("the share-links tool already reports join_url null when not public", () => {
    expect(src).toContain("join_url: isPublic ? shareUrl.join(slug) : null");
  });
});
