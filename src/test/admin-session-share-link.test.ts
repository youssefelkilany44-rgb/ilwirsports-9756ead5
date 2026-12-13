import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { shareUrl } from "@/lib/routes";

/**
 * A finished session drops out of the public list, and the admin sessions row
 * carried no id, slug or URL - so there was no route to a shareable review link
 * for a game that already happened. The row now prints both URLs and copies
 * them; nothing else about the row changes.
 */
describe("admin session row exposes the session's public URLs", () => {
  const source = readFileSync("src/routes/admin.sessions.tsx", "utf8");

  it("prints the canonical session URL and the review URL", () => {
    expect(source).toContain("shareUrl.sessionById(s.id)");
    expect(source).toContain("`${shareUrl.sessionById(s.id)}/review`");
  });

  it("offers a copy affordance for each, with test ids", () => {
    expect(source).toContain('testId="admin-session-copy-url"');
    expect(source).toContain('testId="admin-session-copy-review-url"');
    expect(source).toContain("navigator.clipboard.writeText(value)");
  });

  it("builds an absolute production URL, not a preview host", () => {
    const url = shareUrl.sessionById("11111111-2222-3333-4444-555555555555");
    expect(url).toBe("https://ilwirsports.app/sessions/11111111-2222-3333-4444-555555555555");
  });
});
