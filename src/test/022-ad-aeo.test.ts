import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  routeData: null as any,
  cityRouteData: null as any,
  params: { sport: "futsal" } as Record<string, string>,
  sportHubCoverage: [] as any[],
  sessionRows: [] as any[],
  sessionFromTable: "",
  sessionSelection: "",
  sessionFilters: [] as Array<[string, ...unknown[]]>,
  storeRows: {} as Record<string, any[]>,
}));

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    createFileRoute: () => (options: Record<string, any>) => ({
      options,
      useLoaderData: () => state.cityRouteData ?? state.routeData,
      useParams: () => state.params,
    }),
    Link: ({ children, to, params, ...props }: Record<string, any>) => {
      let href = typeof to === "string" ? to : "#";
      if (params && typeof params === "object") {
        for (const [key, value] of Object.entries(params)) {
          href = href.replace(`$${key}`, String(value));
        }
      }
      return ReactModule.createElement("a", { ...props, href }, children);
    },
    notFound: () => {
      throw new Error("Not found");
    },
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ initialData }: { initialData: unknown }) => ({ data: initialData }),
}));
vi.mock("@/lib/seo-public.functions", () => ({
  getCitySeoData: vi.fn(),
  parseSportCitySlug: (value: string) => {
    const match = value.match(/^([a-z]+)-(.+)$/);
    return match ? { sportSlug: match[1], citySlug: match[2] } : null;
  },
  slugToCityName: (value: string) => value.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" "),
  slugToSportName: (value: string) => value[0].toUpperCase() + value.slice(1),
}));
vi.mock("@/components/seo/NearMeControl", () => ({
  NearMeControl: () => null,
  useNearMe: () => ({
    state: { coords: null, radiusKm: 25, sort: false },
    setState: () => undefined,
    mounted: true,
  }),
}));
vi.mock("@/components/seo/CityDiscoveryModules", () => ({ CityDiscoveryModules: () => null }));
vi.mock("@/components/seo/InternalLinkGraph", () => ({
  InternalLinkGraph: () => null,
  buildGraphHubs: (items: unknown[]) => items,
}));
vi.mock("@/components/seo/PageLocaleSwitcher", () => ({ PageLocaleSwitcher: () => null }));
vi.mock("@/components/identity/PlayerAvatar", () => ({ PlayerAvatar: () => null }));
vi.mock("@/lib/admin-articles.functions", () => ({
  getPublicArticle: vi.fn(),
  getRelatedArticles: vi.fn(),
}));
vi.mock("@/lib/sports-hub.functions", () => ({
  getSportCityHub: vi.fn(),
  getSportHub: vi.fn(),
  listSportHubCoverage: vi.fn(async () => state.sportHubCoverage),
}));
vi.mock("@/lib/discovery-rails.functions", () => ({ getDiscoveryRails: vi.fn() }));
vi.mock("@/lib/ssr-deadline", () => ({
  withDeadline: vi.fn((value: unknown) => Promise.resolve(value)),
  SSR_LOADER_DEADLINE_MS: 1000,
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/seo/DiscoveryRails", () => ({ DiscoveryRails: () => null }));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => ({
    from: (table: string) => {
      const query: any = {
        select: () => query,
        not: () => query,
        order: () => query,
        eq: () => query,
        limit: async () => ({ data: state.storeRows[table] ?? [], error: null }),
      };
      return query;
    },
  }),
}));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  isPublicCatalogueEligible: () => true,
}));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: vi.fn(),
  toReport: (error: unknown) => ({ message: String(error) }),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const query: any = {
    select: vi.fn((columns: string) => {
      state.sessionSelection = columns;
      return query;
    }),
    eq: vi.fn((field: string, value: unknown) => {
      state.sessionFilters.push(["eq", field, value]);
      return query;
    }),
    not: vi.fn((field: string, operator: string, value: unknown) => {
      state.sessionFilters.push(["not", field, operator, value]);
      return query;
    }),
    gte: vi.fn((field: string, value: unknown) => {
      state.sessionFilters.push(["gte", field, value]);
      return query;
    }),
    gt: vi.fn((field: string, value: unknown) => {
      state.sessionFilters.push(["gt", field, value]);
      return query;
    }),
    order: vi.fn(() => query),
    limit: vi.fn(async () => ({ data: state.sessionRows, error: null })),
  };
  return {
    supabaseAdmin: {
      from: vi.fn((table: string) => {
        state.sessionFromTable = table;
        return query;
      }),
    },
  };
});

import { BlogPost } from "@/components/seo/BlogPost";
import { SportHubBody } from "@/components/seo/SportHubBody";
import { Route as SportCityRoute } from "@/routes/sports.$sport.$city";
import { Route as SportRoute } from "@/routes/sports.$sport";
import { Route as LocaleCityRoute } from "@/routes/$locale.$sportCity";
import { buildArticleTitleTag, Route as BlogArticleRoute } from "@/routes/blog.$slug";
import { Route as LlmsRoute } from "@/routes/llms[.]txt";
import { buildOrganizationNode, ORG_SAME_AS } from "@/lib/seo-jsonld";
import { buildCitySeoFaqs } from "@/lib/city-seo-content";
import { parseLocale } from "@/lib/locales";
import { buildSportCityHubContent, buildSportHubContent } from "@/lib/sport-hub-content";
import { LocaleStoreProvider } from "@/lib/i18n";

const blogArticleHead = (article: Record<string, unknown>) => {
  const head = BlogArticleRoute.options.head as unknown as (args: {
    loaderData: Record<string, unknown>;
    params: { slug: string };
  }) => { scripts?: Array<{ children?: string }> };
  const result = head({ loaderData: article, params: { slug: "answer-first-guide" } });
  return (result.scripts ?? [])
    .map((script) => JSON.parse(script.children ?? "{}"))
    .flatMap((payload) => payload["@graph"] ?? [payload]);
};

describe("dynamic article title tags", () => {
  it("keeps the brand suffix when the complete title fits within 60 characters", () => {
    expect(buildArticleTitleTag("A".repeat(45))).toBe(`${"A".repeat(45)} | ILWIR SPORTS`);
    expect(buildArticleTitleTag("A".repeat(45))).toHaveLength(60);
  });

  it("drops the suffix when only the base title fits", () => {
    const base = "Pickup Basketball Dispute Resolution & House Rules Guide";
    expect(buildArticleTitleTag(base)).toBe(base);
    expect(buildArticleTitleTag(base)).toHaveLength(56);
  });

  it("cuts at an eligible phrase boundary or keeps the complete base title", () => {
    expect(buildArticleTitleTag("Two Badminton Courts, Twelve Players: Balanced Queue Strategy")).toBe(
      "Two Badminton Courts, Twelve Players",
    );
    expect(buildArticleTitleTag("Fair Self-Officiating and Dispute Resolution in Pickup Basketball")).toBe(
      "Fair Self-Officiating and Dispute Resolution in Pickup Basketball",
    );
    expect(buildArticleTitleTag("Two Badminton Courts, Twelve Players: Balanced Queue Strategy")).toHaveLength(36);
    expect(buildArticleTitleTag("Fair Self-Officiating and Dispute Resolution in Pickup Basketball")).toHaveLength(65);
  });

  it.each([": ", " | ", " - ", ". "])("cuts only at an eligible %s phrase boundary", (separator) => {
    const phrase = "Community Futsal Hosting and Team Balance";
    expect(buildArticleTitleTag(`${phrase}${separator}A Complete Guide for Community Players`)).toBe(phrase);
  });

  it("does not return a long title cut mid-phrase", () => {
    const base = "Futsal Shoes vs Football Boots: Which Outsole Do You Need for Your Next Match?";
    expect(buildArticleTitleTag(base)).toBe(base);
    expect(buildArticleTitleTag(base)).not.toBe("Futsal Shoes vs Football Boots: Which Outsole Do You");
  });
});

afterEach(() => {
  cleanup();
  state.routeData = null;
  state.cityRouteData = null;
  state.params = { sport: "futsal" };
  state.sportHubCoverage = [];
  state.sessionRows = [];
  state.sessionFromTable = "";
  state.sessionSelection = "";
  state.sessionFilters = [];
  state.storeRows = {};
});

describe("Spec 022 AD T109 answer-first content", () => {
  it.each(["#", "##", "###", "####", "#####", "######"])("uses the body FAQ instead of generated FAQs for a %s heading, preserving FAQPage", (level) => {
    const article = {
      title: "A grounded futsal guide",
      body_md: `${level} Frequently Asked Questions\n\n### Where can we play?\n\nAt the public venue.`,
      related: [],
      rails: null,
      faq: [{ question: "Where can we play?", answer: "At the public venue." }],
    };
    state.routeData = article;
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));
    expect(screen.getAllByRole("heading", { name: /^frequently asked questions$/i })).toHaveLength(1);
    expect(screen.getAllByText("Where can we play?")).toHaveLength(1);
    expect(screen.getAllByText("At the public venue.")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Frequently asked questions" })).not.toBeInTheDocument();
    expect(blogArticleHead(article).find((node) => node["@type"] === "FAQPage")?.mainEntity).toEqual([
      { "@type": "Question", name: "Where can we play?", acceptedAnswer: { "@type": "Answer", text: "At the public venue." } },
    ]);
  });

  it.each(["(FAQ)", "about venues", "— useful answers"])("uses the body FAQ with suffix %s, preserving FAQPage", (suffix) => {
    const article = {
      title: "A grounded futsal guide",
      body_md: `## fReQuEnTlY AsKeD QuEsTiOnS ${suffix}\n\n### Where can we play?\n\nAt the public venue.`,
      related: [], rails: null,
      faq: [{ question: "Where can we play?", answer: "At the public venue." }],
    };
    state.routeData = article;
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));
    expect(screen.getAllByRole("heading", { name: /^frequently asked questions\b/i })).toHaveLength(1);
    expect(screen.getAllByText("Where can we play?")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Frequently asked questions" })).not.toBeInTheDocument();
    expect(blogArticleHead(article).find((node) => node["@type"] === "FAQPage")?.mainEntity).toEqual([
      { "@type": "Question", name: "Where can we play?", acceptedAnswer: { "@type": "Answer", text: "At the public venue." } },
    ]);
  });

  it.each([
    ["pickleball-partner-communication-kitchen-line-basics", "Frequently Asked Questions"],
    ["pickleball-organizing-weekly-community-ladder", "Frequently Asked Questions"],
    ["badminton-mixed-gender-family-friendly-session-guide", "Frequently Asked Questions"],
    ["futsal-split-halves-format-balanced-teams-guide", "Frequently Asked Questions (FAQ)"],
    ["football-pre-match-warmup-structure-social-teams", "Frequently Asked Questions"],
    ["futsal-choosing-modest-breathable-match-kit-guide", "Frequently Asked Questions"],
  ])("renders one FAQ heading for the verified published heading on %s", (slug, heading) => {
    state.routeData = {
      slug, title: "A grounded sports guide", body_md: `## ${heading}\n\nA body answer.`,
      related: [], rails: null, faq: [{ question: "A generated question?", answer: "A generated answer." }],
    };
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));
    expect(screen.getAllByRole("heading", { name: /^frequently asked questions\b/i })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Frequently asked questions" })).not.toBeInTheDocument();
  });

  it.each(["Frequently asked questions", "## Other frequently asked questions", "<!--\n## Frequently asked questions\n-->"])("keeps generated FAQs when the body has no matching rendered heading: %s", (body) => {
    state.routeData = {
      title: "A grounded futsal guide", body_md: body, related: [], rails: null,
      faq: [{ question: "Where can we play?", answer: "At the public venue." }],
    };
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));
    expect(screen.getByRole("region", { name: "Frequently asked questions" })).toHaveTextContent("Where can we play?");
  });

  it("presents each guide intro as an answer-first summary", () => {
    render(
      React.createElement(BlogPost, {
        eyebrow: "GUIDE",
        title: "A factual guide",
        intro: "One public guide summary, grounded in the page content.",
        sections: [],
      }),
    );

    expect(screen.getByRole("region", { name: "Quick answer" })).toHaveTextContent(
      "One public guide summary, grounded in the page content.",
    );
  });

  it("renders the dynamic article excerpt as a visible answer-first summary", () => {
    state.routeData = {
      title: "A grounded futsal guide",
      excerpt: "A concise answer grounded in this public article.",
      body_md: "The full article follows.",
      related: [],
      rails: null,
      faq: [],
    };
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));

    expect(screen.getByRole("region", { name: "Quick answer" })).toHaveTextContent(
      "A concise answer grounded in this public article.",
    );
  });

  it("renders complete dynamic article FAQ pairs that exactly match FAQPage JSON-LD", () => {
    const article = {
      title: "A grounded futsal guide",
      excerpt: "A concise answer grounded in this public article.",
      body_md: "The full article follows.",
      related: [],
      rails: null,
      faq: [
        { question: "Where is the public futsal hub?", answer: "The public hub lists upcoming futsal sessions." },
        { question: "Which question lacks an answer?", answer: "" },
        { question: "   ", answer: "A blank question must not be published." },
        { question: "Which answer is blank?", answer: "   " },
      ],
    };
    state.routeData = article;
    const BlogArticle = BlogArticleRoute.options.component as React.ComponentType;
    render(React.createElement(BlogArticle));

    const faqPage = blogArticleHead(article).find((node) => node["@type"] === "FAQPage");
    expect(screen.getByText("Where is the public futsal hub?")).toBeInTheDocument();
    expect(screen.getByText("The public hub lists upcoming futsal sessions.")).toBeInTheDocument();
    expect(screen.queryByText("Which question lacks an answer?")).not.toBeInTheDocument();
    expect(screen.queryByText("Which answer is blank?")).not.toBeInTheDocument();
    expect(faqPage?.mainEntity).toEqual([
      {
        "@type": "Question",
        name: "Where is the public futsal hub?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "The public hub lists upcoming futsal sessions.",
        },
      },
    ]);
  });

  it("omits FAQPage when no complete visible dynamic article FAQ pair exists", () => {
    const article = {
      title: "A grounded futsal guide",
      excerpt: "A concise answer grounded in this public article.",
      body_md: "The full article follows.",
      related: [],
      rails: null,
      faq: [
        { question: "A question without an answer?", answer: "" },
        { question: "A whitespace-only answer?", answer: "   " },
        { question: "   ", answer: "A whitespace-only question." },
      ],
    };
    const faqPage = blogArticleHead(article).find((node) => node["@type"] === "FAQPage");

    expect(faqPage).toBeUndefined();
  });

  it("puts a factual city-hub summary before the session list", () => {
    const session = {
      id: "session-1",
      slug: "futsal-kuala-lumpur",
      title: "Futsal this weekend",
      start_at: "2026-10-24T10:00:00.000Z",
      city: "Kuala Lumpur",
      venue_name: "Court A",
    };
    const content = buildSportCityHubContent({
      sport: { slug: "futsal", name: "Futsal" },
      city: { slug: "kuala-lumpur", name: "Kuala Lumpur" },
      recentSessions: [session],
      topClubs: [],
      articles: [],
      indexable: true,
    } as any);
    state.cityRouteData = {
      sport: { slug: "futsal", name: "Futsal" },
      city: { slug: "kuala-lumpur", name: "Kuala Lumpur" },
      recentSessions: [session],
      topClubs: [],
      articles: [],
      indexable: true,
      rails: null,
      content,
    };

    const head = SportCityRoute.options.head as (args: {
      loaderData: typeof state.cityRouteData;
      params: { sport: string; city: string };
    }) => { scripts?: Array<{ children?: string }> };
    const scripts = head({
      loaderData: state.cityRouteData,
      params: { sport: "futsal", city: "kuala-lumpur" },
    }).scripts ?? [];
    const graph = scripts.map((script) => JSON.parse(script.children ?? "{}"));
    const faqPage = graph.find((node) => node["@type"] === "FAQPage");

    const CityHub = SportCityRoute.options.component as React.ComponentType;
    render(React.createElement(CityHub));
    const summary = screen.getByRole("region", { name: "Quick answer" });
    const sessionsHeading = screen.getByRole("heading", { name: "Upcoming sessions" });

    expect(summary).toHaveTextContent("1 upcoming public futsal session");
    expect(summary.compareDocumentPosition(sessionsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(content.faqs[0].q)).toBeInTheDocument();
    expect(faqPage?.mainEntity).toEqual(
      content.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: { "@type": "Answer", text: faq.a },
      })),
    );
  });
});

describe("Spec 022 AD T109 factual schema", () => {
  const hubPayload = {
    sport: { slug: "futsal", name: "Futsal" },
    cities: [{ name: "Kuala Lumpur", slug: "kuala-lumpur", sessions: 2, clubs: 1 }],
    recentSessions: [
      { id: "s1", slug: "s1", title: "Session 1", start_at: "2026-10-24", city: "Kuala Lumpur", venue_name: "Court A" },
      { id: "s2", slug: "s2", title: "Session 2", start_at: "2026-10-25", city: "Kuala Lumpur", venue_name: "Court B" },
    ],
    topClubs: [{ id: "c1", slug: "c1", name: "KL Futsal Club", city: "Kuala Lumpur", member_count: 12 }],
    articles: [],
    hasContent: true,
  } as any;

  it("keeps sport and city hub FAQs tied to the live counts shown on the page", () => {
    const sportFaqs = buildSportHubContent(hubPayload).faqs;
    const cityFaqs = buildSportCityHubContent({
      ...hubPayload,
      city: { name: "Kuala Lumpur", slug: "kuala-lumpur" },
      indexable: true,
    }).faqs;

    expect(sportFaqs).toEqual([
      {
        q: "How many upcoming public futsal sessions are shown here?",
        a: "2 upcoming public futsal sessions are shown in the current list.",
      },
      {
        q: "How many public futsal clubs are shown here?",
        a: "1 public futsal club is shown in the current list.",
      },
    ]);
    expect(cityFaqs).toEqual([
      {
        q: "How many upcoming public futsal sessions are listed in Kuala Lumpur?",
        a: "2 upcoming public futsal sessions are currently shown in Kuala Lumpur.",
      },
      {
        q: "How many public futsal clubs are listed in Kuala Lumpur?",
        a: "1 public futsal club is currently shown in Kuala Lumpur.",
      },
    ]);
  });

  it("does not render unsupported service claims in sport or city hub copy", () => {
    const payload = {
      ...hubPayload,
      recentSessions: [
        { ...hubPayload.recentSessions[0], title: "Futsal this weekend", venue_name: "Court A" },
        { ...hubPayload.recentSessions[1], title: "Futsal next week", venue_name: "Court B" },
      ],
      topClubs: [
        { ...hubPayload.topClubs[0], name: "KL Futsal Club" },
      ],
      articles: [
        {
          slug: "futsal-guide",
          title: "Futsal rules guide",
          excerpt: "A published guide excerpt.",
          published_at: "2026-10-23T00:00:00.000Z",
          hero_url: null,
        },
      ],
    } as any;
    const cityPayload = {
      ...payload,
      city: { name: "Kuala Lumpur", slug: "kuala-lumpur" },
      indexable: true,
    };

    for (const content of [buildSportHubContent(payload), buildSportCityHubContent(cityPayload)]) {
      const { container, unmount } = render(React.createElement(SportHubBody, { content }));
      const visible = container.textContent ?? "";

      expect(visible).not.toMatch(
        /verified hosts|identity-verified|refund policy|physically checked|attendance and on-court conduct|self-cleaning|predictable income|beginners-welcome|weekend mornings/i,
      );
      unmount();
    }
  });

  it("renders actual sessions, venues, clubs and published article names in hub copy", () => {
    const payload = {
      ...hubPayload,
      recentSessions: [
        { ...hubPayload.recentSessions[0], title: "Futsal this weekend", venue_name: "Court A" },
        { ...hubPayload.recentSessions[1], title: "Futsal next week", venue_name: "Court B" },
      ],
      topClubs: [{ ...hubPayload.topClubs[0], name: "KL Futsal Club" }],
      articles: [
        {
          slug: "futsal-guide",
          title: "Futsal rules guide",
          excerpt: "A published guide excerpt.",
          published_at: "2026-10-23T00:00:00.000Z",
          hero_url: null,
        },
      ],
    } as any;
    const content = buildSportCityHubContent({
      ...payload,
      city: { name: "Kuala Lumpur", slug: "kuala-lumpur" },
      indexable: true,
    });
    const { container } = render(React.createElement(SportHubBody, { content }));
    const visible = container.textContent ?? "";

    expect(visible).toContain("Futsal this weekend");
    expect(visible).toContain("Court A");
    expect(visible).toContain("KL Futsal Club");
    expect(visible).toContain("Futsal rules guide");
    expect(visible).toContain("Kuala Lumpur");
  });

  it("keeps the sport hub route summary payload-backed and emits no unsupported HowTo schema", () => {
    const payload = {
      ...hubPayload,
      recentSessions: [
        { ...hubPayload.recentSessions[0], title: "Futsal this weekend", venue_name: "Court A" },
      ],
      topClubs: [{ ...hubPayload.topClubs[0], name: "KL Futsal Club" }],
    };
    const content = buildSportHubContent(payload);
    state.routeData = { ...payload, rails: null, content };

    const head = SportRoute.options.head as unknown as (args: {
      loaderData: typeof state.routeData;
      params: { sport: string };
    }) => { scripts?: Array<{ children?: string }> };
    const graph = (head({
      loaderData: state.routeData,
      params: { sport: "futsal" },
    }).scripts ?? []).flatMap((script) => {
      const node = JSON.parse(script.children ?? "{}");
      return node["@graph"] ?? [node];
    });
    const SportHub = SportRoute.options.component as React.ComponentType;
    const { container } = render(React.createElement(SportHub));
    const visible = container.textContent ?? "";

    expect(visible).toContain("1 upcoming public futsal session");
    expect(visible).toContain("1 public futsal club");
    expect(visible).not.toMatch(/verified hosts|identity-verified|refund policy|physically checked/i);
    expect(graph.some((node) => node["@type"] === "HowTo")).toBe(false);
  });

  it("keeps localized city FAQs visible and identical to FAQPage JSON-LD when indexed", () => {
    const session = {
      id: "session-locale-1",
      slug: "futsal-kuala-lumpur",
      title: "Futsal this weekend",
      start_at: "2026-10-24T10:00:00.000Z",
      city: "Kuala Lumpur",
      venue_name: "Court A",
      fee_cents: 1000,
      currency: "MYR",
      capacity: 10,
      sport: "Futsal",
      lat: null,
      lng: null,
    };
    const summary = {
      count: 1,
      priceRanges: [{ currency: "MYR", count: 1, minFeeCents: 1000, maxFeeCents: 1000 }],
    };
    const localizedData = {
      sport: "Futsal",
      city: "Kuala Lumpur",
      sportSlug: "futsal",
      citySlug: "kuala-lumpur",
      clubs: [],
      sessions: [session],
      tournaments: [],
      profiles: [],
      trendingSports: [],
      summary,
      locale: parseLocale("en-my")!,
    };
    const faqs = buildCitySeoFaqs("Futsal", "Kuala Lumpur", summary);
    state.cityRouteData = localizedData;
    state.params = { locale: "en-my", sportCity: "futsal-kuala-lumpur" };

    const head = LocaleCityRoute.options.head as unknown as (args: {
      loaderData: typeof localizedData;
      params: { locale: string; sportCity: string };
    }) => { scripts?: Array<{ children?: string }>; links?: Array<{ rel?: string; href?: string }> };
    const headResult = head({
      loaderData: localizedData,
      params: { locale: "en-my", sportCity: "futsal-kuala-lumpur" },
    });
    expect(headResult.links).toContainEqual({
      rel: "canonical",
      href: "https://ilwirsports.app/en-my/futsal-kuala-lumpur",
    });
    const graph = (headResult.scripts ?? []).map((script) => JSON.parse(script.children ?? "{}"));
    const faqPage = graph.flatMap((node) => node["@graph"] ?? [node]).find((node) => node["@type"] === "FAQPage");
    expect(faqPage?.mainEntity).toEqual(
      faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: { "@type": "Answer", text: faq.a },
      })),
    );

    const CityPage = LocaleCityRoute.options.component as React.ComponentType;
    // 022 W5: SportSessionSummary reads t(), so the page needs the locale provider (as under __root).
    render(React.createElement(LocaleStoreProvider as any, { initial: "en" }, React.createElement(CityPage)));
    const summaryRegion = screen.getByRole("region", { name: "Upcoming futsal in Kuala Lumpur" });
    const sessionsHeading = screen.getByRole("heading", {
      name: "Upcoming futsal sessions in Kuala Lumpur",
    });
    expect(summaryRegion).toHaveTextContent("1 upcoming public futsal session");
    expect(summaryRegion.compareDocumentPosition(sessionsHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const faq of faqs) {
      expect(screen.getByText(faq.q)).toBeInTheDocument();
      expect(
        screen.getByText((text) => text.replace(/\u00a0/g, " ") === faq.a.replace(/\u00a0/g, " ")),
      ).toBeInTheDocument();
    }

    const emptyData = { ...localizedData, summary: { count: 0, priceRanges: [] }, sessions: [] };
    const emptyHead = head({
      loaderData: emptyData,
      params: { locale: "en-my", sportCity: "futsal-kuala-lumpur" },
    });
    const emptyGraph = (emptyHead.scripts ?? []).map((script) => JSON.parse(script.children ?? "{}"));
    expect(emptyGraph.flatMap((node) => node["@graph"] ?? [node]).some((node) => node["@type"] === "FAQPage")).toBe(false);
  });

  it("uses the canonical organization names and one shared sameAs list", () => {
    const root = readFileSync(resolve(process.cwd(), "src", "routes", "__root.tsx"), "utf8");
    const organization = buildOrganizationNode();

    expect(organization).toMatchObject({
      name: "ILWIR SPORTS",
      legalName: "KILANY (M) SDN BHD",
    });
    expect(organization.sameAs).toEqual(ORG_SAME_AS);
    expect(root).toContain("sameAs: ORG_SAME_AS");
    expect(root).toContain("name: ORG_NAME");
    expect(root).toContain("legalName: ORG_LEGAL_NAME");
  });
});

describe("Spec 022 AD T109 llms.txt public inventory", () => {
  it("lists indexable hubs and only future non-QA public session pages", async () => {
    state.sportHubCoverage = [
      { sport: "futsal", city: "kuala-lumpur", cityName: "Kuala Lumpur", lastmod: "2026-10-23" },
    ];
    const futureStart = new Date(Date.now() + 60_000).toISOString();
    const pastStart = new Date(Date.now() - 60_000).toISOString();
    state.sessionRows = [
      { slug: "futsal-kuala-lumpur", title: "Futsal this weekend", start_at: futureStart },
      { slug: "futsal-yesterday", title: "Futsal yesterday", start_at: pastStart },
      { slug: "qa-bracket-futsal", title: "[QA] futsal preview", start_at: futureStart },
      { slug: "qa-hyphen-futsal", title: "QA-futsal preview", start_at: futureStart },
      { slug: "qa-underscore-futsal", title: "qa_futsal preview", start_at: futureStart },
      { slug: "qa-space-futsal", title: "qa futsal preview", start_at: futureStart },
      { slug: "test-futsal-preview", title: "Test futsal preview", start_at: futureStart },
      { slug: "test-underscore-futsal", title: "test_futsal preview", start_at: futureStart },
      { slug: "test-space-futsal", title: "test futsal preview", start_at: futureStart },
    ];

    const server = LlmsRoute.options.server as unknown as {
      handlers: { GET: () => Promise<Response> };
    };
    const get = server.handlers.GET;
    const response = await get();
    const body = await response.text();

    expect(body).toContain("## Public sport hubs");
    expect(body).toContain("[Futsal in Kuala Lumpur](/sports/futsal/kuala-lumpur)");
    expect(body).toContain("## Indexable public sessions");
    expect(body).toContain("[Futsal this weekend](/session/futsal-kuala-lumpur)");
    expect(body).not.toContain("/session/futsal-yesterday");
    for (const slug of [
      "qa-bracket-futsal",
      "qa-hyphen-futsal",
      "qa-underscore-futsal",
      "qa-space-futsal",
      "test-futsal-preview",
      "test-underscore-futsal",
      "test-space-futsal",
    ]) {
      expect(body).not.toContain(`/session/${slug}`);
    }
    expect(body).toContain("ILWIR SPORTS");
    expect(body).toContain("KILANY (M) SDN BHD");
    expect(state.sessionFromTable).toBe("sessions");
    expect(state.sessionSelection).toBe("slug, title, start_at");
    expect(state.sessionFilters).toContainEqual(["eq", "visibility", "public"]);
    expect(state.sessionFilters).toContainEqual(["not", "slug", "is", null]);
    expect(state.sessionFilters).toContainEqual(["gt", "start_at", expect.any(String)]);
    expect(body).not.toContain("Court A");
  });
});
