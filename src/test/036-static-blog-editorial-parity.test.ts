import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const file = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");
describe("Spec 036: permanent sports guides share CMS editorial reading system", () => {
  it("all permanent /blog guides use the single shared BlogPost shell", () => {
    const files = readdirSync(resolve(process.cwd(), "src/routes"))
      .filter((x) => /^blog\.[a-z0-9-]+\.tsx$/.test(x) && x !== "blog.index.tsx");
    expect(files.length).toBeGreaterThanOrEqual(12);
    for (const name of files) {
      const contents = file(`src/routes/${name}`);
      expect(contents, `${name} must use the shared BlogPost`).toContain("<BlogPost");
    }
  });
  it("uses semantic headings and paragraphs styled by the same source-owned reading class", () => {
    const blog = file("src/components/seo/BlogPost.tsx");
    const cms = file("src/routes/blog.$slug.tsx");
    const css = file("src/styles.css");
    expect(blog).toContain('className="ilwir-reading-content"');
    expect(blog).toContain("<h2>{s.heading}</h2>");
    expect(blog).toContain("<p key={i}>{paragraph}</p>");
    expect(cms).toContain("ilwir-reading-content");
    expect(css).toContain(".ilwir-reading-content > h2");
    expect(css).toContain(".ilwir-reading-content > p");
    expect(css).toContain(".ilwir-reading-content > :first-child");
  });
  it("preserves CTAs and deterministic date formatting across server/client timezones", () => {
    const blog = file("src/components/seo/BlogPost.tsx");
    expect(blog).toContain("{sections.map((s) => (");
    expect(blog).toContain("href={cta.to}");
    expect(blog).toContain('href="/sessions"');
    expect(blog).toContain('timeZone: "Asia/Kuala_Lumpur"');
    expect(blog).not.toContain('text-[15px] leading-relaxed text-mist');
  });
});
