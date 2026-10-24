import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  article: {
    title: "A grounded sports guide",
    excerpt: "A short factual summary.",
    body_md: "## Guide\n\nFactual article content.",
    published_at: "2026-05-19T00:00:00.000Z",
    updated_at: null,
    hero_url: null,
    author_name: "ILWIR Editorial",
    sport_slug: null,
    country_code: null,
    city: null,
    related: [],
    rails: null,
  },
  routeData: null as unknown,
  founderNode: {
    "@type": "Person",
    "@id": "https://ilwirsports.app/#founder",
    name: "Yusuf Hatem",
    jobTitle: "Founder, ILWIR Sports",
  },
}));

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    createFileRoute: () => (options: Record<string, unknown>) => ({
      options,
      useLoaderData: () => state.routeData ?? state.article,
    }),
    Link: ({ children, to, params, ...props }: Record<string, unknown>) => {
      const href = typeof to === "string" && params && typeof params === "object"
        ? to.replace("$slug", String((params as Record<string, unknown>).slug ?? ""))
        : to;
      return ReactModule.createElement("a", { ...props, href }, children as React.ReactNode);
    },
    notFound: () => { throw new Error("Not found"); },
    redirect: (options: Record<string, unknown>) => Object.assign(new Error("redirect"), { options }),
  };
});
vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (handler: (args: { data: unknown }) => unknown) =>
      (args: { data: unknown }) => handler(args),
  };
  return {
    createServerFn: () => chain,
    createMiddleware: () => ({ server: () => ({}) }),
    useServerFn: (fn: unknown) => fn,
  };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: async () => ({ data: [] }),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/admin-articles.functions", () => ({
  getPublicArticle: vi.fn(),
  getRelatedArticles: vi.fn(),
}));
vi.mock("@/lib/seo-jsonld", () => ({
  buildArticleGraph: vi.fn(),
  buildBreadcrumbJsonLd: vi.fn(() => ({ "@type": "BreadcrumbList" })),
  buildFounderPersonNode: vi.fn(() => state.founderNode),
  FOUNDER_NAME: "Yusuf Hatem",
  FOUNDER_LEGACY_NAMES: ["Yusuf Kilany"],
  FOUNDER_TITLE: "Founder, ILWIR Sports",
  FOUNDER_JOB_TITLE: "Graduate Mechatronics Engineer",
  FOUNDER_PROFILE_SLUG: "yusuf-hatem",
  FOUNDER_EDUCATION: ["De Montfort University", "Asia Pacific University"],
  FOUNDER_LANGUAGES: ["ar", "en", "ms"],
  jsonLdScript: vi.fn((node: unknown) => JSON.stringify(node)),
}));
vi.mock("@/lib/seo-taxonomy", () => ({ getSport: () => null }));
vi.mock("@/lib/discovery-rails.functions", () => ({ getDiscoveryRails: vi.fn() }));
vi.mock("@/lib/ssr-deadline", () => ({
  withDeadline: vi.fn((value: unknown) => Promise.resolve(value)),
  SSR_LOADER_DEADLINE_MS: 1000,
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/seo/DiscoveryRails", () => ({ DiscoveryRails: () => null }));

import { Route } from "@/routes/blog.$slug";
import { Route as AuthorRoute } from "@/routes/authors.$slug";
import { buildFounderPersonNode } from "@/lib/seo-jsonld";

afterEach(cleanup);

describe("Spec 022 AD T102 author policy link", () => {
  it("gives each public article a link to the editorial policy", () => {
    const BlogArticle = Route.options.component as React.ComponentType;
    render(<BlogArticle />);

    const link = screen.getByRole("link", { name: "Editorial policy" });
    expect(link.getAttribute("href")).toBe("/editorial-policy");
  });
});

type LoadedAuthor = { author: Record<string, any>; articles: unknown[]; rails: unknown };
const loadAuthor = AuthorRoute.options.loader as unknown as (args: {
  params: { slug: string };
}) => Promise<LoadedAuthor>;

describe("Spec 022 AD T102 founder author profile", () => {
  it("keeps a profile under owner review out of public output and the index", async () => {
    const ownerNotes = readFileSync(
      resolve(process.cwd(), "docs", "content", "owner-notes.md"),
      "utf8",
    );
    expect(ownerNotes).toContain("## B. Owner first-hand notes");
    expect(ownerNotes).not.toMatch(/^#{2,3}.*\bFounder(?: biography| profile)?\b/im);

    // No live profile is under review: the owner confirmed the founder facts. The withheld-biography
    // behaviour is still pinned, on a synthetic pending record through the same render and head code.
    const data: LoadedAuthor = {
      author: { slug: "pending-profile", name: "Pending Writer", ownerReview: true },
      articles: [],
      rails: null,
    };
    expect(data.author.bio).toBeUndefined();
    expect(data.author.ownerReview).toBe(true);

    state.routeData = data;
    const FounderPage = AuthorRoute.options.component as React.ComponentType;
    const { container } = render(<FounderPage />);
    // Negative control: no placeholder text reaches the public page.
    expect(container.textContent).not.toMatch(/OWNER REVIEW/);
    expect(container.textContent).not.toMatch(/pending owner review/i);
    expect(container.textContent).not.toMatch(/Founder biography/i);
    expect(screen.queryByText("Expertise")).not.toBeInTheDocument();
    expect(screen.queryByText("Sports covered")).not.toBeInTheDocument();

    const buildHead = AuthorRoute.options.head as unknown as (args: {
      loaderData: typeof data;
      params: { slug: string };
    }) => { scripts?: string[]; meta?: Array<Record<string, string>> };
    const head = buildHead({ loaderData: data, params: { slug: "pending-profile" } });
    // While under review the page is kept out of the index.
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,nofollow" });
    // No Person / ProfilePage JSON-LD for an unapproved biography.
    const types = head.scripts?.map((value) => JSON.parse(value)["@type"]) ?? [];
    expect(types).not.toContain("ProfilePage");
    expect(buildFounderPersonNode).not.toHaveBeenCalled();
  });

  it("publishes the owner-confirmed founder profile as an indexable Person page without private facts", async () => {
    const data = await loadAuthor({ params: { slug: "yusuf-hatem" } });
    expect(data.author).toMatchObject({
      slug: "yusuf-hatem",
      name: "Yusuf Hatem",
      role: "Graduate Mechatronics Engineer",
    });
    expect(data.author.ownerReview).toBeFalsy();
    expect(data.author.bio).toContain("BEM-registered Graduate Engineer");
    // Nothing private is published: no contact details, registration number, nationality, birth date or address.
    expect(JSON.stringify(data.author)).not.toMatch(/@|\+?\d{7,}|nationality|date of birth|address|passport/i);

    state.routeData = data;
    const Page = AuthorRoute.options.component as React.ComponentType;
    const { container } = render(<Page />);
    expect(container.textContent).toContain("Yusuf Hatem");
    expect(container.textContent).toContain("Graduate Mechatronics Engineer");
    expect(container.textContent).toContain("Selected projects");
    expect(container.textContent).not.toMatch(/OWNER REVIEW/);

    const buildHead = AuthorRoute.options.head as unknown as (args: {
      loaderData: typeof data;
      params: { slug: string };
    }) => { scripts?: string[]; meta?: Array<Record<string, string>> };
    const head = buildHead({ loaderData: data, params: { slug: "yusuf-hatem" } });
    expect(head.meta).not.toContainEqual({ name: "robots", content: "noindex,nofollow" });
    const profile = (head.scripts ?? []).map((value) => JSON.parse(value)).find((node) => node["@type"] === "ProfilePage");
    expect(profile?.mainEntity).toMatchObject({
      "@type": "Person",
      name: "Yusuf Hatem",
      jobTitle: "Graduate Mechatronics Engineer",
    });
    // sameAs stays out until the owner confirms a public profile link.
    expect(profile?.mainEntity).not.toHaveProperty("sameAs");
  });

  it("301-redirects the retired slug to the canonical founder profile", async () => {
    const thrown = await loadAuthor({ params: { slug: "yusuf-kilany" } }).then(
      () => null,
      (error: unknown) => error,
    );
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as { options?: unknown }).options).toMatchObject({
      to: "/authors/$slug",
      params: { slug: "yusuf-hatem" },
      statusCode: 301,
    });
  });
});
