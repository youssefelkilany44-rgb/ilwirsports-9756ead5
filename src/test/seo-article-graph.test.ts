/**
 * Phase-5 authority CI gate.
 *
 * Fails if an article page's JSON-LD graph is missing any of the
 * E-E-A-T signals Google relies on to understand ILWIR Editorial as a
 * real sports authority: Article + Person/Author + Organization +
 * BreadcrumbList (+ FAQPage when the article has FAQs). Also verifies
 * the editorial author page route file exists so /authors/ilwir-editorial
 * is never orphaned.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildArticleGraph, ORG_ID, EDITORIAL_ORGANIZATION_ID } from "@/lib/seo-jsonld";

const url = "https://ilwirsports.app/blog/sample";
const baseInput = {
  article: {
    url,
    title: "Sample",
    description: "Desc",
    datePublished: "2026-01-01",
    authorName: "ILWIR Editorial",
  },
  breadcrumbs: [
    { name: "Home", url: "https://ilwirsports.app" },
    { name: "Blog", url: "https://ilwirsports.app/blog" },
    { name: "Sample", url },
  ],
};

function nodesByType(graph: any, type: string) {
  return graph["@graph"].filter((n: any) => n["@type"] === type);
}

describe("Article authority @graph (Phase-5)", () => {
  it("connects Article ↔ Person/Author ↔ Organization ↔ Breadcrumb", () => {
    const g = buildArticleGraph(baseInput);
    expect(g["@context"]).toBe("https://schema.org");

    const article = nodesByType(g, "Article")[0];
    const org = nodesByType(g, "Organization")[0];
    const editorial = nodesByType(g, "Organization").find(
      (n: { "@id"?: string }) => n["@id"] === EDITORIAL_ORGANIZATION_ID,
    );
    const crumb = nodesByType(g, "BreadcrumbList")[0];

    expect(article, "Article node missing").toBeTruthy();
    expect(org, "Organization node missing").toBeTruthy();
    expect(editorial, "Editorial organization missing").toBeTruthy();
    expect(nodesByType(g, "Person")).toHaveLength(0);
    expect(crumb, "BreadcrumbList missing").toBeTruthy();

    // Relationship graph wiring.
    expect(article.publisher).toEqual({ "@id": ORG_ID });
    expect(article.author).toEqual({ "@id": EDITORIAL_ORGANIZATION_ID });
    expect(editorial.parentOrganization).toEqual({ "@id": ORG_ID });
    expect(crumb["@id"]).toBe(`${url}#breadcrumb`);
  });

  it("emits FAQPage when the article has FAQs", () => {
    const g = buildArticleGraph({
      ...baseInput,
      faq: [{ question: "Q?", answer: "A." }],
    });
    const faq = nodesByType(g, "FAQPage")[0];
    expect(faq, "FAQPage missing when faq supplied").toBeTruthy();
    expect(faq.mainEntity[0]["@type"]).toBe("Question");
    expect(faq.mainEntity[0].acceptedAnswer["@type"]).toBe("Answer");
  });

  it("does not emit an empty FAQPage", () => {
    const g = buildArticleGraph({ ...baseInput, faq: [] });
    expect(nodesByType(g, "FAQPage")).toHaveLength(0);
  });

  it("article route emits the graph (not legacy split scripts)", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src/routes/blog.$slug.tsx"), "utf8");
    expect(src).toMatch(/buildArticleGraph\(/);
    expect(src).toMatch(/related/); // related-articles internal-linking block stays wired
  });

  it("editorial author page is reachable (route file present)", () => {
    const p = path.join(process.cwd(), "src/routes/authors.$slug.tsx");
    expect(fs.existsSync(p), "/authors/$slug route missing").toBe(true);
    const src = fs.readFileSync(p, "utf8");
    expect(src).toMatch(/ilwir-editorial/);
    expect(src).toMatch(/ProfilePage/);
    expect(src).toMatch(/Person/);
  });
});
