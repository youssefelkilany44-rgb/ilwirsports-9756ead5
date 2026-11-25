/**
 * Phase C W3b — the Journal hub (`/blog`) and its review aggregation.
 *
 * - The live list and counts come from the route loader, so SSR and the
 *   client render the same content.
 * - The count badge is hidden when there is no live data, never "0 guides".
 * - A live article with no publish date shows no date (no invented fallback).
 * - Verified-review reads page past the PostgREST 1000-row default cap.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";

const state = vi.hoisted(() => ({ loaderData: null as any }));

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    createFileRoute: () => (options: Record<string, unknown>) => ({
      options,
      useLoaderData: () => state.loaderData,
      useSearch: () => ({}),
    }),
    Link: ({ children, to, params, preload, search, ...props }: Record<string, any>) =>
      ReactModule.createElement("a", { ...props, href: String(to).replace("$sessionId", params?.sessionId ?? "") }, children),
  };
});
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn, middleware: () => ({}) }),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/recap-auto.server", () => ({
  buildAutoRecapOnSessionEnd: vi.fn(),
  buildRecapInternalLinks: vi.fn(() => []),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));

import { Route } from "@/routes/blog.index";
import { groupJournalCounts, fetchVerifiedReviewRows } from "@/lib/journal.functions";

afterEach(() => {
  cleanup();
  state.loaderData = null;
});

function article(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    slug: "live-futsal-guide",
    title: "Live Futsal Guide",
    excerpt: "A live guide.",
    hero_url: null,
    sport_slug: "futsal",
    city: "Kuala Lumpur",
    country_code: "MY",
    published_at: "2026-10-01T00:00:00.000Z",
    updated_at: null,
    author_name: "ILWIR Editorial",
    ...overrides,
  };
}

function loaded(articles: any[]) {
  return { articles, counts: groupJournalCounts(articles), recaps: [] };
}

describe("Phase C W3b — the hub reads its data in the route loader", () => {
  it("declares a loader that fetches the journal overview", () => {
    const loader = (Route.options as any).loader;
    expect(typeof loader).toBe("function");
    const src = readFileSync(resolvePath(process.cwd(), "src/routes/blog.index.tsx"), "utf8");
    expect(src).toMatch(/loader:\s*async/);
    expect(src).toContain("getJournalOverview");
  });
});

describe("Phase C W3b — the count badge is live, never a placeholder", () => {
  it("is hidden when the live data is unavailable", () => {
    state.loaderData = null;
    const Page = (Route.options as any).component as React.ComponentType;
    render(<Page />);
    expect(screen.queryByText(/published guide/i)).toBeNull();
  });

  it("shows the live count once there is data (positive control)", () => {
    state.loaderData = loaded([article()]);
    const Page = (Route.options as any).component as React.ComponentType;
    render(<Page />);
    expect(screen.getByText(/1 published guide/i)).toBeTruthy();
  });
});

describe("Phase C W3b — no invented fallback date", () => {
  it("a live article without a publish date renders no <time> element", () => {
    state.loaderData = loaded([article({ published_at: null, updated_at: null })]);
    const Page = (Route.options as any).component as React.ComponentType;
    const { container } = render(<Page />);
    const link = container.querySelector('a[href="/blog/live-futsal-guide"]');
    expect(link).not.toBeNull();
    expect(link!.querySelector("time")).toBeNull();
  });

  it("a live article with a date keeps its real date (positive control)", () => {
    state.loaderData = loaded([article({ published_at: "2026-10-01T00:00:00.000Z" })]);
    const Page = (Route.options as any).component as React.ComponentType;
    const { container } = render(<Page />);
    const time = container.querySelector('a[href="/blog/live-futsal-guide"] time');
    expect(time?.getAttribute("datetime")).toBe("2026-10-01");
  });

  it("the component source no longer contains the fallback date literal", () => {
    const src = readFileSync(resolvePath(process.cwd(), "src/routes/blog.index.tsx"), "utf8");
    expect(src).not.toMatch(/updated_at\s*\?\?\s*"2026-08-24"/);
  });
});

describe("Phase C W3b — directory counts are rendered from the live rows", () => {
  it("shows the sport chip with the live count", () => {
    state.loaderData = loaded([article(), article({ id: "a2", slug: "second", sport_slug: "futsal" })]);
    const Page = (Route.options as any).component as React.ComponentType;
    render(<Page />);
    const group = screen.getByRole("region", { name: /journal directory/i });
    expect(group.textContent).toContain("futsal");
    expect(group.textContent).toContain("2");
  });
});

describe("Spec 036 — journal browse categories", () => {
  it("filters by source article type without removing links from the default SSR directory", () => {
    state.loaderData = loaded([
      article({ id: "session-1", slug: "public-match", title: "Public Match Story", session_id: "match-id" }),
      article({ id: "product-1", slug: "official-kit", title: "Official Kit Guide", product_id: "product-id" }),
      article({ id: "guide-1", slug: "playing-advice", title: "Playing Advice" }),
    ]);
    const Page = (Route.options as any).component as React.ComponentType;
    render(<Page />);
    expect(screen.getByText("Public Match Story")).toBeTruthy();
    expect(screen.getByText("Official Kit Guide")).toBeTruthy();
    expect(screen.getByText("Playing Advice")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Session stories/i }));
    expect(screen.getByText("Public Match Story")).toBeTruthy();
    expect(screen.queryByText("Official Kit Guide")).toBeNull();
    expect(screen.queryByText("Playing Advice")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Store & kits/i }));
    expect(screen.getByText("Official Kit Guide")).toBeTruthy();
    expect(screen.queryByText("Public Match Story")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Latest & all/i }));
    expect(screen.getByText("Public Match Story")).toBeTruthy();
    expect(screen.getByText("Official Kit Guide")).toBeTruthy();
  });
  it("has a functional way out of a category without indexable stories", () => {
    state.loaderData = loaded([article({ slug: "catalog-kit", title: "Catalog Kit", product_id: "product-only" })]);
    const Page = (Route.options as any).component as React.ComponentType;
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: /Session stories/i }));
    expect(screen.getByText("New stories are on the way")).toBeTruthy();
    expect(screen.getByText("Find a session").closest("a")?.getAttribute("href")).toBe("/sessions");
    const allArticles = screen.getByRole("link", { name: "Explore all articles" });
    expect(allArticles.getAttribute("href")).toBe("/blog");
    fireEvent.click(allArticles);
    expect(screen.getByText("Catalog Kit")).toBeTruthy();
    expect(screen.queryByText("New stories are on the way")).toBeNull();
  });
});

describe("Phase C W3b — verified review rows are paged, not capped at 1000", () => {
  function fakeDb(total: number) {
    const all = Array.from({ length: total }, (_, i) => ({ id: `r${i}`, session_id: "s1", stars: 4 }));
    const calls: Array<[string, unknown]> = [];
    const db = {
      from: (table: string) => {
        const b: any = {
          select: () => b,
          in: (col: string, vals: unknown) => {
            calls.push([`in:${col}`, vals]);
            return b;
          },
          eq: (col: string, val: unknown) => {
            calls.push([`eq:${col}`, val]);
            return b;
          },
          order: () => b,
          range: (from: number, to: number) => {
            calls.push(["range", [from, to]]);
            return Promise.resolve({ data: all.slice(from, to + 1), error: null });
          },
        };
        calls.push(["table", table]);
        return b;
      },
    };
    return { db, calls };
  }

  it("returns every row across pages", async () => {
    const { db } = fakeDb(2505);
    const rows = await fetchVerifiedReviewRows(db, ["s1"]);
    expect(rows).toHaveLength(2505);
  });

  it("requests successive ranges and stops on a short page", async () => {
    const { db, calls } = fakeDb(2505);
    await fetchVerifiedReviewRows(db, ["s1"]);
    const ranges = calls.filter(([k]) => k === "range").map(([, v]) => v);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("keeps the Phase C filter: verified attendance and verified reviewer only", async () => {
    const { db, calls } = fakeDb(3);
    await fetchVerifiedReviewRows(db, ["s1"]);
    expect(calls).toContainEqual(["eq:verified_attendance", true]);
    expect(calls).toContainEqual(["eq:reviewer_kind", "verified"]);
    expect(calls).toContainEqual(["eq:consent_public", true]);
  });

  it("throws on a read error instead of undercounting", async () => {
    const db = {
      from: () => {
        const b: any = {
          select: () => b,
          in: () => b,
          eq: () => b,
          order: () => b,
          range: () => Promise.resolve({ data: null, error: { message: "boom" } }),
        };
        return b;
      },
    };
    await expect(fetchVerifiedReviewRows(db, ["s1"])).rejects.toThrow();
  });
});
