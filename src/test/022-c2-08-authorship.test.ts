import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { displayArticleAuthor, linkedArticleAuthor } from "@/lib/article-author-identity";
import {
  buildFounderPersonNode,
  FOUNDER_LEGACY_NAMES,
  FOUNDER_NAME,
  FOUNDER_PROFILE_SLUG,
} from "@/lib/seo-jsonld";

/**
 * C2-08 — authorship and AdSense trust surfaces.
 *
 * The only author facts that may be published are the owner-confirmed set in
 * AUTHOR_FACTS_YUSUF_HATEM.md (2026-10-24). These tests pin that set, pin that no
 * private detail reaches the author, About or founder JSON-LD sources, and pin the
 * disclosures AdSense review looks for. Visible copy is checked as source text, so
 * the OWNER REVIEW code comments are part of the contract.
 */

function read(rel: string): string {
  return readFileSync(path.resolve(process.cwd(), rel), "utf8");
}

/** Source without block or line comments, so OWNER REVIEW markers never satisfy a visible-text check. */
function code(rel: string): string {
  return read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("C2-08 founder identity uses only owner-confirmed facts", () => {
  it("uses the canonical name and retains the verified alternate name for visible founder bylines", () => {
    expect(FOUNDER_NAME).toBe("Yusuf Hatem");
    expect(FOUNDER_LEGACY_NAMES).toEqual(["Yusuf Kilany"]);
    expect(FOUNDER_PROFILE_SLUG).toBe("yusuf-hatem");
  });

  it("builds the Person node from the facts file and leaves sameAs out", () => {
    const node = buildFounderPersonNode() as Record<string, any>;
    expect(node["@type"]).toBe("Person");
    expect(node.name).toBe("Yusuf Hatem");
    expect(node.alternateName).toEqual(["Yusuf Kilany"]);
    expect(node.jobTitle).toBe("Graduate Mechatronics Engineer");
    expect(node.url).toBe("https://ilwirsports.app/authors/yusuf-hatem");
    expect(node.worksFor).toBeDefined();
    expect(node.alumniOf.map((school: { name: string }) => school.name)).toEqual([
      "De Montfort University",
      "Asia Pacific University",
    ]);
    expect(node.knowsLanguage).toEqual(["ar", "en", "ms"]);
    expect(node).not.toHaveProperty("sameAs");
  });

  it("never publishes phone, e-mail, registration number, nationality, birth date or address", () => {
    for (const rel of ["src/routes/authors.$slug.tsx", "src/routes/about.tsx", "src/lib/seo-jsonld.ts"]) {
      const src = code(rel);
      expect(src, rel).not.toMatch(/nationality|date of birth|home address|passport|\+60|\b01\d-?\d{7,8}\b/i);
      expect(src, rel).not.toMatch(/\bBEM[- ]?\d{3,}/);
      expect(src, rel).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    }
  });
});

describe("C2-08 bylines and profile links", () => {
  it("links the founder name from the shared byline component", () => {
    expect(code("src/components/seo/BlogPost.tsx")).toMatch(/to="\/authors\/\$slug"/);
  });

  it("gives every founder-bylined article the profile slug", () => {
    const blogDir = path.resolve(process.cwd(), "src/routes");
    const founderPosts = readdirSync(blogDir).filter(
      (file) => file.startsWith("blog.") && read(path.join("src/routes", file)).includes("Yusuf Hatem"),
    );
    expect(founderPosts.length).toBeGreaterThanOrEqual(8);
    for (const file of founderPosts) {
      expect(read(path.join("src/routes", file)), file).toContain('profileSlug: "yusuf-hatem"');
    }
  });

  it("301-redirects the retired profile slug to the canonical one", () => {
    expect(code("src/routes/authors.$slug.tsx")).toMatch(/statusCode: 301/);
  });

  it("keeps an explicitly selected verified founder alias visible and linked to the canonical person", () => {
    expect(code("src/lib/admin-articles.functions.ts")).toMatch(/displayArticleAuthor/);
    expect(displayArticleAuthor("Yusuf Kilany")).toEqual({
      byline: "Yusuf Kilany", title: "Founder, ILWIR Sports",
    });
    expect(linkedArticleAuthor("Yusuf Kilany").href).toBe("/authors/yusuf-hatem");
  });
});

describe("C2-08 About names the operator and links the trust set", () => {
  it("About names the operator, the company, and links the profile and editorial policy", () => {
    const src = code("src/routes/about.tsx");
    expect(src).toContain("Yusuf Hatem");
    expect(src).toContain("KILANY (M) SDN BHD");
    expect(src).toMatch(/to="\/authors\/\$slug"/);
    expect(src).toMatch(/to="\/editorial-policy"/);
  });
});

describe("C2-08 AdSense disclosures and reachability", () => {
  it("privacy discloses Google advertising cookies with both opt-out links, flagged for owner review", () => {
    const raw = read("src/routes/privacy.tsx");
    expect(raw).toContain("https://adssettings.google.com");
    expect(raw).toContain("https://www.aboutads.info");
    expect(raw).toMatch(/\{\/\* OWNER REVIEW: Google's standard advertising-cookie disclosure/);
    expect(raw).toMatch(/target="_blank"\s+rel="noopener noreferrer"/);
  });

  it("the footer links Terms next to Privacy", () => {
    expect(read("src/routes/__root.tsx")).toContain('{ label: "Terms", href: "/terms" }');
  });

  it("the contact page flags the unconfirmed reply time instead of inventing one", () => {
    expect(read("src/routes/contact.tsx")).toMatch(/OWNER REVIEW: no reply-time promise/);
    expect(code("src/routes/contact.tsx")).not.toMatch(/within \d+ (hours?|days?)|reply within/i);
  });
});
