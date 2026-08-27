/**
 * A 404 that renders under the attempted route's head inherited a title like
 * "Sports in Malaysia | ILWIR SPORTS" — the page returned 404 while announcing
 * itself as a real one. It also offered a single exit.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SRC = readFileSync(resolve(process.cwd(), "src/routes/__root.tsx"), "utf8");
const COMPONENT = SRC.slice(
  SRC.indexOf("function NotFoundComponent()"),
  SRC.indexOf("function extractErrorDetails"),
);

describe("NotFoundComponent", () => {
  it("says what the page is instead of inheriting a real page's title", () => {
    expect(COMPONENT).toContain('document.title = "Page not found');
  });

  it("restores the previous title when the visitor navigates away", () => {
    expect(COMPONENT).toContain("document.title = previousTitle");
  });

  it("marks itself noindex, so a 404 can never be indexed on its own", () => {
    expect(COMPONENT).toMatch(/meta\.name = "robots"/);
    expect(COMPONENT).toMatch(/noindex/);
  });

  it("follows outbound links rather than dead-ending crawlers", () => {
    // "noindex, follow" keeps the internal links on the page useful.
    expect(COMPONENT).toContain("noindex, follow");
  });

  it("removes the meta tag on unmount so it cannot leak to the next page", () => {
    expect(COMPONENT).toContain("meta.remove()");
  });

  it("offers more than one way out", () => {
    const links = [...COMPONENT.matchAll(/<Link\s+to="([^"]+)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(new Set(links).size).toBe(links.length);
    expect(links).toContain("/");
  });
});
