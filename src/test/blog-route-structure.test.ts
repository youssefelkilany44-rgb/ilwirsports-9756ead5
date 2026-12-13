import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Blog SSR / route-structure guards (HANDOFF 4a).
 *
 * The 2026-08 blog routing fix split the monolithic `blog.tsx` into a
 * dedicated flat index (`blog.index.tsx`) plus per-article routes. These
 * static tests pin the structure that makes correct SSR matching possible:
 *
 *  - `/blog` resolves to a real index route (not swallowed by `$slug`).
 *  - `blog.$slug` exists separately and is documented as the fall-through.
 *  - The generated route tree parents BOTH to the ROOT route (flat), so
 *    there is no parent-child nesting between the index and article routes —
 *    i.e. `/blog` never renders through `$slug`, and `/blog/<slug>` never
 *    inherits the index's loader/head.
 *  - The sitemap lists `/blog` and every known slug (crawl parity with SSR).
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("blog route structure (SSR matching contract)", () => {
  const indexSrc = read("src/routes/blog.index.tsx");
  const slugSrc = read("src/routes/blog.$slug.tsx");
  const tree = read("src/routeTree.gen.ts");

  it("blog.index registers the exact /blog/ path as its own file route", () => {
    expect(indexSrc).toContain('createFileRoute("/blog/")');
  });

  it("blog.$slug is a separate dynamic route (not the index)", () => {
    expect(slugSrc).toContain('createFileRoute("/blog/$slug")');
    // Fall-through contract: unknown slugs 404 via notFound(), never render
    // the index list.
    expect(slugSrc).toContain("throw notFound()");
  });

  it("generated tree: BlogIndexRoute parents directly to rootRouteImport", () => {
    const block = tree.match(
      /const BlogIndexRoute = BlogIndexRouteImport\.update\(\{[\s\S]*?\}\s*as any\)/,
    );
    expect(block, "BlogIndexRoute block missing from routeTree.gen.ts").toBeTruthy();
    expect(block![0]).toContain("getParentRoute: () => rootRouteImport");
  });

  it("generated tree: BlogSlugRoute parents directly to rootRouteImport", () => {
    const block = tree.match(
      /const BlogSlugRoute = BlogSlugRouteImport\.update\(\{[\s\S]*?\}\s*as any\)/,
    );
    expect(block, "BlogSlugRoute block missing from routeTree.gen.ts").toBeTruthy();
    expect(block![0]).toContain("getParentRoute: () => rootRouteImport");
  });

  it("no blog route nests under another blog route (flat siblings)", () => {
    // If either blog route were a CHILD of the other, its getParentRoute
    // would reference the sibling instead of the root. Pin both to root.
    for (const name of ["BlogIndexRoute", "BlogSlugRoute"]) {
      const re = new RegExp(
        `const ${name} = \\w+\\.update\\(\\{[\\s\\S]*?getParentRoute: \\(\\) => (\\w+)`,
      );
      const m = tree.match(re);
      expect(m, `${name} block missing`).toBeTruthy();
      expect(`${name} parents to ${m![1]}`).toBe(`${name} parents to rootRouteImport`);
    }
  });

  it("index and $slug are distinct route ids in the generated tree", () => {
    expect(tree).toContain(`id: '/blog/'`);
    expect(tree).toContain(`id: '/blog/$slug'`);
  });

  it("sitemap-blog feed submits /blog only, never the noindexed legacy guides", () => {
    // Packet 2G (2026-12-14): the legacy guides are still routed and still
    // linked from the index, but each serves `noindex, follow`, so submitting
    // them was the sitemap contradicting the page. /blog itself stays.
    const shared = read("src/lib/sitemap-shared.ts");
    expect(shared).toContain(`{ path: "/blog",`);
    const slugs = [
      "best-futsal-courts-kuala-lumpur",
      "padel-malaysia-2026-guide",
      "how-to-host-your-first-sports-session",
      "badminton-petaling-jaya-courts",
      "padel-subang-where-to-play",
    ];
    for (const slug of slugs) {
      expect(shared).not.toContain(`path: "/blog/${slug}"`);
    }
  });
});
