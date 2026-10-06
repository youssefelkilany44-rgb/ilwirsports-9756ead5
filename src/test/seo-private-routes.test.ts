import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("private app route indexing", () => {
  // /deen became a public hub in FR-016-33 (library + FAQ for guests only);
  // its private worship data is pinned in growth-016.test.ts instead.
  it.each(["src/routes/_tabs.profile.tsx"])(
    "%s remains out of public search indexes",
    (file) => {
      expect(readFileSync(file, "utf8")).toContain(
        '{ name: "robots", content: "noindex,nofollow,noarchive" }',
      );
    },
  );

  it("keeps private routes crawlable so Google can read their noindex tags", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).not.toContain("Disallow: /profile");
    expect(robots).not.toContain("Disallow: /deen");
  });
});
