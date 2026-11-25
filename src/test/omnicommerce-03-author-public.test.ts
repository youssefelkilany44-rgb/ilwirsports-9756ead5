import { describe, expect, it } from "vitest";
import type { PublicAuthorProfile } from "@/lib/article-author-profile";
import { buildPublicAuthorNode, profileMatchesByline } from "@/lib/article-author-public";
import { linkedArticleAuthor } from "@/lib/article-author-identity";
import { buildArticleGraph } from "@/lib/seo-jsonld";
import { entityOwnsSocialImage } from "@/lib/store/entity-social-meta";

const profile = (patch: Partial<PublicAuthorProfile> = {}): PublicAuthorProfile => ({
  slug: "fixture-author",
  kind: "person",
  revision: 7,
  name: "Fixture Author",
  aliases: ["Fixture Author", "Historical Fixture"],
  bio: "Approved fixture biography.",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitUrl: null,
  ...patch,
});
const article = {
  url: "https://ilwirsports.app/blog/fixture",
  title: "Fixture",
  description: "Fixture description",
  datePublished: "2026-11-25T00:00:00Z",
  authorName: "Fixture Author",
};
describe("approved author identity consumers", () => {
  it("preserves the stored historical byline while linking its exact approved alias", () => {
    const p = profile();
    expect(linkedArticleAuthor("Historical Fixture", { status: "published", profile: p })).toEqual({
      name: "Historical Fixture",
      href: "/authors/fixture-author",
      avatar: null,
    });
    expect(profileMatchesByline(p, "historical fixture")).toBe(false);
  });
  it("does not borrow another profile's public identity or portrait", () => {
    const p = profile({ portraitUrl: "/authors/yusuf-hatem-avatar.jpg" });
    expect(linkedArticleAuthor("Unrelated Fixture", { status: "published", profile: p })).toEqual({
      name: "Unrelated Fixture",
      href: null,
      avatar: null,
    });
  });
  it("keeps the verified founder fallback only when profile storage is unavailable", () => {
    expect(linkedArticleAuthor("Yusuf Kilany", { status: "unavailable", profile: null })).toEqual({
      name: "Yusuf Kilany",
      href: "/authors/yusuf-hatem",
      avatar: "/authors/yusuf-hatem-avatar.jpg",
    });
    expect(linkedArticleAuthor("Yusuf Kilany", { status: "absent", profile: null })).toEqual({
      name: "Yusuf Kilany",
      href: null,
      avatar: null,
    });
  });
  it("never turns a blank or unknown byline into the founder", () => {
    expect(linkedArticleAuthor(" ").name).toBe("ILWIR Editorial");
    expect(linkedArticleAuthor("Unknown Fixture").avatar).toBeNull();
  });
  it("publishes only the approved founder facts supplied by the selected revision", () => {
    const node = buildPublicAuthorNode(
      profile({
        slug: "yusuf-hatem",
        name: "Yusuf Hatem",
        aliases: ["Yusuf Hatem", "Yusuf Kilany"],
        bio: "Approved revised fixture bio.",
        role: "Approved fixture role",
        education: [],
        languages: [],
        portraitUrl: "/authors/yusuf-hatem-avatar.jpg",
      }),
    );
    expect(node["@id"]).toBe("https://ilwirsports.app/#founder");
    expect(node.description).toBe("Approved revised fixture bio.");
    expect(node.jobTitle).toBe("Approved fixture role");
    expect(node).not.toHaveProperty("alumniOf");
    expect(node).not.toHaveProperty("knowsLanguage");
    expect(node.image).toBe("https://ilwirsports.app/authors/yusuf-hatem-avatar.jpg");
  });
  it("keeps Editorial an Organization and does not emit person-only fields", () => {
    const node = buildPublicAuthorNode(
      profile({
        slug: "ilwir-editorial",
        name: "ILWIR Editorial",
        aliases: ["ILWIR Editorial"],
        kind: "organization",
        role: "invalid fixture role",
        education: ["invalid fixture school"],
      }),
    );
    expect(node["@type"]).toBe("Organization");
    expect(node).not.toHaveProperty("jobTitle");
    expect(node).not.toHaveProperty("alumniOf");
    expect(node).not.toHaveProperty("worksFor");
    expect(node).toHaveProperty("parentOrganization");
  });
  it("does not invent an affiliation or credentials for independent authors", () => {
    const node = buildPublicAuthorNode(profile());
    for (const field of [
      "worksFor",
      "parentOrganization",
      "alumniOf",
      "jobTitle",
      "knowsLanguage",
    ]) {
      expect(node).not.toHaveProperty(field);
    }
  });
  it("links the article graph to the same approved author node used by the profile page", () => {
    const p = profile();
    const graph = buildArticleGraph({ article: { ...article, authorProfile: p }, breadcrumbs: [] })[
      "@graph"
    ] as Array<Record<string, unknown>>;
    const author = graph.find((node) => node["@type"] === "Person")!;
    expect(author).toEqual(buildPublicAuthorNode(p));
    expect(graph[0]!.author).toEqual({ "@id": author["@id"] });
  });
  it("does not resurrect founder credentials for a known absent public profile", () => {
    const graph = buildArticleGraph({
      article: { ...article, authorName: "Yusuf Hatem", authorProfile: null },
      breadcrumbs: [],
    })["@graph"] as Array<Record<string, unknown>>;
    expect(graph[0]!.author).toEqual({ "@type": "Person", name: "Yusuf Hatem" });
    expect(graph.some((node) => node["@id"] === "https://ilwirsports.app/#founder")).toBe(false);
  });
  it("preserves the verified legacy graph for callers without a profile lookup", () => {
    const graph = buildArticleGraph({
      article: { ...article, authorName: "Yusuf Kilany" },
      breadcrumbs: [],
    })["@graph"] as Array<Record<string, unknown>>;
    expect(graph[0]!.author).toEqual({ "@id": "https://ilwirsports.app/#founder" });
  });
  it("gives exact author entity routes ownership of their SSR social image", () => {
    expect(entityOwnsSocialImage("/authors/yusuf-hatem")).toBe(true);
    expect(entityOwnsSocialImage("/authors/fixture-author/")).toBe(true);
    expect(entityOwnsSocialImage("/authors")).toBe(false);
    expect(entityOwnsSocialImage("/authors/fixture/private")).toBe(false);
  });
});
