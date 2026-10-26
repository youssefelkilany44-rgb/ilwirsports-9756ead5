import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Route as PlayRoute } from "@/routes/play";

// head() is synchronous for /play; typed loosely because TanStack's head signature takes a context arg.
const playHead = (
  PlayRoute.options.head as unknown as () => {
    meta: Array<Record<string, string>>;
    links: Array<Record<string, string>>;
  }
)();

describe("private app route indexing", () => {
  // /deen became a public hub in FR-016-33 (library + FAQ for guests only);
  // its private worship data is pinned in growth-016.test.ts instead.
  it.each(["src/routes/_tabs.profile.tsx"])("%s remains out of public search indexes", (file) => {
    expect(readFileSync(file, "utf8")).toContain(
      '{ name: "robots", content: "noindex,nofollow,noarchive" }',
    );
  });

  it("keeps private routes crawlable so Google can read their noindex tags", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).not.toContain("Disallow: /profile");
    expect(robots).not.toContain("Disallow: /deen");
  });

  it("/play declares an indexable robots policy", () => {
    const robots = playHead.meta.find((meta: any) => meta.name === "robots");
    expect(robots?.content).toBe("index, follow");
  });

  it("/play declares its canonical public URL", () => {
    const canonical = playHead.links.find((link: any) => link.rel === "canonical");
    expect(canonical?.href).toBe("https://ilwirsports.app/play");
  });
});
