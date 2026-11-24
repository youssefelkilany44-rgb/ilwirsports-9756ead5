import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ROUTES = [
  {
    file: "src/routes/api.public.store-feed.google[.]xml.ts",
    contentType: "application/xml; charset=utf-8",
  },
  {
    file: "src/routes/api.public.store-feed.meta[.]csv.ts",
    contentType: "text/csv; charset=utf-8",
  },
  {
    file: "src/routes/api.public.store-feed.tiktok[.]csv.ts",
    contentType: "text/csv; charset=utf-8",
  },
];

describe("public Store feed HEAD metadata", () => {
  it.each(ROUTES)("$file serves the real feed metadata for HEAD", ({ file, contentType }) => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain("HEAD: async ({ request })");
    expect(source).toContain(`"Content-Type": "${contentType}"`);
    expect(source).toContain("ETag: etag");
    expect(source).not.toContain('"Last-Modified": lastModified');
    expect(source).toContain("...FEED_CACHE_HEADERS");
    expect(source).toContain("new Response(null");
  });
});
