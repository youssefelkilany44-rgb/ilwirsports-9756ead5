import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  fillEmptyArticleMetadata,
  hasAuthoredArticleBody,
  mergeGeneratedIntoBlankArticle,
  type EditorialFields,
} from "@/lib/article-autofix-safe";

const author: EditorialFields = {
  title: "A real match diary",
  slug: "a-real-match-diary",
  excerpt: "An owner's eyewitness notes from Ampang, supported by attendance data.",
  body_md: "# A real match diary\n\nIndependent reporting by the host.",
  seo_title: "",
  meta_description: "",
  faq: [{ q: "How long?", a: "75 minutes (verified)." }],
};
const ai: EditorialFields = {
  title: "Generic generated title",
  slug: "generic-generated-title",
  excerpt: "Generated excerpt",
  body_md: "# Generated article\n\nThis is not the owner's text.",
  seo_title: "Generic generated SEO",
  meta_description: "Generic generated meta",
  faq: [{ q: "Guess?", a: "Invented." }],
};

describe("Spec036 FR036-41: safe article auto-fix", () => {
  it("handles nullable persisted metadata without replacing authored content or FAQ", () => {
    const original = { ...author, slug: null, excerpt: null, seo_title: null, meta_description: null, faq: null, id: "existing", status: "draft" };
    const next = fillEmptyArticleMetadata(original);
    expect(next.body_md).toBe(author.body_md);
    expect(next.title).toBe(author.title);
    expect(next.faq).toBeNull();
    expect(next.slug).toBe("a-real-match-diary");
    expect(next.meta_description).toBe("");
    expect(next.id).toBe("existing");
    expect(next.status).toBe("draft");
    expect(mergeGeneratedIntoBlankArticle({ ...original, body_md: "" }, { ...ai, faq: null }).faq).toEqual([]);
  });
  it("recognizes any nonblank authored body, even when short and missing links", () => {
    expect(hasAuthoredArticleBody(author)).toBe(true);
    expect(hasAuthoredArticleBody({ body_md: "  \n  " })).toBe(false);
    expect(hasAuthoredArticleBody({ body_md: "A short but original draft" })).toBe(true);
  });

  it("never destroys a long-form article just for missing links or metadata", () => {
    const next = mergeGeneratedIntoBlankArticle(author, ai);
    expect(next.body_md).toBe(author.body_md);
    expect(next.title).toBe(author.title);
    expect(next.slug).toBe(author.slug);
    expect(next.faq).toEqual(author.faq);
    expect(next.seo_title).toBe(author.title);
    expect(next.meta_description).toBe(author.excerpt);
    expect(author.seo_title).toBe("");
  });

  it("preserves all nonblank authored metadata and avoids fake links", () => {
    const source = { ...author, seo_title: "Manually reviewed", meta_description: "Original meta" };
    const result = fillEmptyArticleMetadata(source);
    expect(result).toEqual(source);
    expect(result.body_md).not.toContain("](/");
  });

  it("fills blank fields without altering an existing title, slug, FAQ or publication state", () => {
    const empty = {
      ...author, body_md: " ", slug: "", seo_title: "", meta_description: "",
      status: "draft", id: "fixture-not-persisted",
    };
    const r = mergeGeneratedIntoBlankArticle(empty, ai);
    expect(r.title).toBe(author.title);
    expect(r.slug).toBe("a-real-match-diary");
    expect(r.body_md).toBe(ai.body_md);
    expect(r.seo_title).toBe(author.title);
    expect(r.meta_description).toBe(author.excerpt);
    expect(r.faq).toEqual(author.faq);
    expect(r.status).toBe("draft");
    expect(r.id).toBe(empty.id);
  });

  it("fills an entirely blank draft with suggestions, but does not publish it", () => {
    const empty = {
      ...author, title:"", slug:"", excerpt:"", body_md:"", seo_title:"",
      meta_description:"",faq:[],status:"draft",
    };
    const r = mergeGeneratedIntoBlankArticle(empty, ai);
    expect(r.title).toBe(ai.title);
    expect(r.body_md).toBe(ai.body_md);
    expect(r.faq).toEqual(ai.faq);
    expect(r.status).toBe("draft");
    expect(empty.body_md).toBe("");
  });

  it("editor auto-fix explicitly previews suggestions without save/hero side effects", () => {
    const source = readFileSync("src/routes/admin.articles.$id.tsx", "utf8");
    const autoFix = source.slice(source.indexOf("async function autoFixIssues()"), source.indexOf("async function runPreview()"));
    expect(autoFix).toContain("hasAuthoredArticleBody(form)");
    expect(autoFix).toContain("mergeGeneratedIntoBlankArticle");
    expect(autoFix).toContain("await checkLinksFor(next)");
    expect(autoFix).not.toContain("await save(");
    expect(autoFix).not.toContain("generateHero(");
    expect(autoFix).not.toContain("status: \"published\"");
    const manual = source.slice(source.indexOf("async function aiGenerate()"), source.indexOf("const { data } = useQuery"));
    expect(manual).toMatch(/hasAuthoredArticleBody\(form\)\s*&&\s*!window\.confirm\(/);
  });
});
