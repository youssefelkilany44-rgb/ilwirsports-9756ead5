import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const createServerFn = () => {
    const chain: any = {
      validator: null,
      middleware: () => chain,
      inputValidator: (validator: any) => {
        chain.validator = validator;
        return chain;
      },
      handler: (handler: any) => (args: any) =>
        handler({ ...args, data: chain.validator ? chain.validator(args?.data ?? {}) : args?.data }),
    };
    return chain;
  };
  return { createServerFn };
});

const fromMock = vi.fn();
const writeAdminAudit = vi.fn();

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (...args: any[]) => fromMock(...args) },
}));

vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: vi.fn(),
  recordAdminAuditWithResult: vi.fn(),
  writeAdminAudit,
}));

const functions = readFileSync(resolve(process.cwd(), "src/lib/admin-articles.functions.ts"), "utf8");
const listRoute = readFileSync(resolve(process.cwd(), "src/routes/admin.articles.tsx"), "utf8");

function builder(result: any) {
  const q: any = {
    select: vi.fn(() => q),
    update: vi.fn(() => q),
    eq: vi.fn(() => q),
    maybeSingle: vi.fn(async () => result),
    then: (resolveResult: (value: any) => unknown) => resolveResult(result),
  };
  return q;
}

describe("admin article list status transition contract", () => {
  beforeEach(() => {
    fromMock.mockReset();
    writeAdminAudit.mockReset();
  });

  it("keeps publish validation on the server's current article row", () => {
    expect(listRoute).toContain("transitionArticleStatus");
    expect(listRoute).not.toContain("useServerFn(upsertArticle)");
    expect(listRoute).toContain("transitionFn({ data: { id: row.id, status } })");
    expect(functions).toContain("const ARTICLE_STATUS_READ_SELECT");
    expect(functions).toContain("buildReadinessReport({");
    expect(functions).toContain(".update({ status: data.status, published_at: nextPublishedAt })");
    expect(functions).toContain("update = update.eq(\"updated_at\", current.updated_at)");
  });

  it("does not reintroduce a client-side empty SEO payload", () => {
    expect(listRoute).not.toContain("body_md: row.body_md ?? \"\"");
    expect(listRoute).not.toContain("faq: []");
  });

  it("loads the current row and applies a narrow draft transition", async () => {
    const current = {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "draft-article",
      title: "Draft article",
      body_md: "",
      hero_url: null,
      author_name: null,
      faq: [],
      sport_slug: null,
      country_code: null,
      city: null,
      status: "published",
      published_at: "2026-09-11T00:00:00.000Z",
      featured: false,
      updated_at: "2026-09-11T00:00:00.000Z",
    };
    const updated = { ...current, status: "draft" };
    const roleQuery = builder({ data: [{ role: "admin" }], error: null });
    const readQuery = builder({ data: current, error: null });
    const updateQuery = builder({ data: updated, error: null });
    fromMock.mockReturnValueOnce(roleQuery).mockReturnValueOnce(readQuery).mockReturnValueOnce(updateQuery);

    const { transitionArticleStatus } = await import("@/lib/admin-articles.functions");
    const row = await (transitionArticleStatus as any)({
      data: { id: current.id, status: "draft" },
      context: { userId: "admin-1", claims: { email: "admin@example.test" } },
    });

    expect(row).toEqual(updated);
    expect(readQuery.select).toHaveBeenCalledWith(expect.stringContaining("body_md"));
    expect(updateQuery.update).toHaveBeenCalledWith({
      status: "draft",
      published_at: current.published_at,
    });
    expect(updateQuery.eq).toHaveBeenCalledWith("updated_at", current.updated_at);
    expect(writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "article.unpublish", targetId: current.id }),
    );
  });
});
