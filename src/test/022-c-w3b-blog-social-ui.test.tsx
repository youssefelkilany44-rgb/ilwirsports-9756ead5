/**
 * Phase C W3b — the article social block on `/blog/$slug`.
 *
 * Signed-out readers get a sign-in prompt instead of the composer and Like.
 * A failed comment read shows a retry state, never "No comments yet".
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";

const state = vi.hoisted(() => ({
  auth: { user: null as null | { id: string }, loading: false },
  social: {} as any,
  loaderData: null as unknown,
}));

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    createFileRoute: () => (options: Record<string, unknown>) => ({
      options,
      useLoaderData: () => state.loaderData,
    }),
    Link: ({ children, to, search, hash, params, ...props }: Record<string, any>) =>
      ReactModule.createElement("a", { ...props, href: to }, children),
    notFound: () => {
      throw new Error("Not found");
    },
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => state.social,
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => ({}),
}));
// The blog route imports the session reviews section, which loads this server module.
vi.mock("@/lib/session-reviews.functions", () => ({ listPublicSessionReviews: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => state.auth }));
vi.mock("@/components/auth/SignInToContinue", () => ({
  useSignInSearch: () => ({ redirect: "/blog/x" }),
}));
vi.mock("@/lib/article-social.functions", () => ({
  getArticleSocial: vi.fn(),
  toggleArticleReaction: vi.fn(),
  submitArticleComment: vi.fn(),
  articleCommentRefusalMessage: () => "refused",
  articleReactionLabel: (n: number) => (n ? `Like this article (${n})` : "Like this article"),
}));
vi.mock("@/lib/admin-articles.functions", () => ({
  getPublicArticle: vi.fn(),
  getRelatedArticles: vi.fn(),
}));
vi.mock("@/lib/discovery-rails.functions", () => ({ getDiscoveryRails: vi.fn() }));
vi.mock("@/lib/ssr-deadline", () => ({
  withDeadline: vi.fn((v: unknown) => Promise.resolve(v)),
  SSR_LOADER_DEADLINE_MS: 1000,
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/seo/DiscoveryRails", () => ({ DiscoveryRails: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { Route } from "@/routes/blog.$slug";

const ARTICLE = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "A grounded sports guide",
  excerpt: "A short factual summary.",
  body_md: "Factual article content.",
  published_at: "2026-05-19T00:00:00.000Z",
  updated_at: null,
  hero_url: null,
  author_name: "ILWIR Editorial",
  sport_slug: null,
  country_code: null,
  city: null,
  related: [],
  rails: null,
};

(state as any).loaderData = ARTICLE;

afterEach(() => {
  cleanup();
  state.auth = { user: null, loading: false };
  state.social = {};
});

function renderArticle(social: any, user: { id: string } | null) {
  state.auth = { user, loading: false };
  state.social = { refetch: vi.fn(), ...social };
  const BlogArticle = Route.options.component as React.ComponentType;
  return render(<BlogArticle />);
}

describe("Phase C W3b — signed-out readers see a sign-in prompt", () => {
  const ok = { isPending: false, isError: false, data: { count: 2, reacted: false, comments: [] } };

  it("shows no composer and no Like button when signed out", () => {
    renderArticle(ok, null);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /like this article/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /post comment/i })).toBeNull();
  });

  it("shows a sign-in link instead", () => {
    renderArticle(ok, null);
    expect(screen.getByText(/Sign in to join the conversation/i)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("href")).toBe("/login");
  });

  it("negative control: a signed-in reader gets the composer and Like", () => {
    renderArticle(ok, { id: "u1" });
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /like this article/i })).toBeTruthy();
    expect(screen.queryByText(/Sign in to join the conversation/i)).toBeNull();
  });
});

describe("Phase C W3b — comment read states are honest", () => {
  it("a failed read shows a retry state, never 'No comments yet'", () => {
    const refetch = vi.fn();
    renderArticle({ isPending: false, isError: true, data: undefined, refetch }, null);
    expect(screen.queryByText(/No comments yet/i)).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/could not load/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("a pending read shows loading, not an empty thread", () => {
    renderArticle({ isPending: true, isError: false, data: undefined }, null);
    expect(screen.queryByText(/No comments yet/i)).toBeNull();
    expect(screen.getByText(/Loading comments/i)).toBeTruthy();
  });

  it("a successful empty read does say 'No comments yet' (positive control)", () => {
    renderArticle({ isPending: false, isError: false, data: { count: 0, reacted: false, comments: [] } }, { id: "u1" });
    expect(screen.getByText(/No comments yet/i)).toBeTruthy();
  });
});

describe("Phase C W3b — the route reads the real auth hook", () => {
  it("signedIn comes from useAuth in @/lib/auth", () => {
    const src = readFileSync(resolvePath(process.cwd(), "src/routes/blog.$slug.tsx"), "utf8");
    expect(src).toMatch(/from "@\/lib\/auth"/);
    expect(src).toMatch(/useAuth\(\)/);
  });
});
