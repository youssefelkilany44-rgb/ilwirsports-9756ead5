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
    name: "Yusuf Kilany",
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
  FOUNDER_NAME: "Yusuf Kilany",
  FOUNDER_TITLE: "Founder, ILWIR Sports",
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

describe("Spec 022 AD T102 founder author profile", () => {
  it("shows an owner-review placeholder and uses the shared founder Person node", async () => {
    const ownerNotes = readFileSync(
      resolve(process.cwd(), "docs", "content", "owner-notes.md"),
      "utf8",
    );
    expect(ownerNotes).toContain("## B. Owner first-hand notes");
    expect(ownerNotes).not.toMatch(/^#{2,3}.*\bFounder(?: biography| profile)?\b/im);

    const loadAuthor = AuthorRoute.options.loader as unknown as (args: {
      params: { slug: string };
    }) => Promise<{
      author: {
        slug: string;
        name: string;
        bio?: string;
        ownerReview?: boolean;
        expertise?: string[];
        sports?: string[];
      };
      articles: unknown[];
      rails: unknown;
    }>;
    const data = await loadAuthor({ params: { slug: "yusuf-kilany" } });

    expect(data.author).toMatchObject({ slug: "yusuf-kilany", name: "Yusuf Kilany" });
    expect(data.author.bio).toBeUndefined();
    expect(data.author.ownerReview).toBe(true);

    state.routeData = data;
    const FounderPage = AuthorRoute.options.component as React.ComponentType;
    render(<FounderPage />);
    expect(screen.getByText("[OWNER REVIEW]")).toBeInTheDocument();
    expect(screen.getByText(/founder biography is pending owner review/i)).toBeInTheDocument();
    expect(screen.queryByText("Expertise")).not.toBeInTheDocument();
    expect(screen.queryByText("Sports covered")).not.toBeInTheDocument();

    const buildHead = AuthorRoute.options.head as unknown as (args: {
      loaderData: typeof data;
      params: { slug: string };
    }) => { scripts?: string[] };
    const head = buildHead({ loaderData: data, params: { slug: "yusuf-kilany" } });
    expect(buildFounderPersonNode).toHaveBeenCalled();
    const profile = head.scripts?.map((value) => JSON.parse(value)).find((value) => value["@type"] === "ProfilePage");
    expect(profile?.mainEntity).toEqual(state.founderNode);
  });
});
