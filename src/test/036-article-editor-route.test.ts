import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const list = readFileSync("src/routes/admin.articles.tsx", "utf8");
const editor = readFileSync("src/routes/admin.articles.$id.tsx", "utf8");
const tree = readFileSync("src/routeTree.gen.ts", "utf8");
const backend = readFileSync("src/lib/admin-articles.functions.ts", "utf8");

describe("Spec036 N08/N09: article editor route must be reachable", () => {
  it("renders article list only for exact /admin/articles and outlets all child routes", () => {
    expect(list).toContain('component: ArticlesRoute');
    expect(list).toContain('useRouterState({ select: (state) => state.location.pathname })');
    expect(list).toContain('pathname === "/admin/articles" || pathname === "/admin/articles/"');
    expect(list).toContain('<ArticlesList />');
    expect(list).toContain('<Outlet />');
  });

  it("preserves the typed nested $id route and existing edit links", () => {
    expect(tree).toContain("'/admin/articles/$id'");
    expect(tree).toContain("parentRoute: typeof AdminArticlesRoute");
    expect(editor).toContain('createFileRoute("/admin/articles/$id")');
    expect(list).toContain('to="/admin/articles/$id"');
  });

  it("keeps editor action tap targets at least 44px and stacks dates on narrow screens", () => {
    expect(editor).toContain('grid grid-cols-1 gap-3 sm:grid-cols-2');
    const saveDraftIndex = editor.indexOf("onClick={saveDraft}");
    expect(saveDraftIndex).toBeGreaterThan(-1);
    expect(editor.slice(saveDraftIndex, saveDraftIndex + 500)).toContain("min-h-11");
    for (const action of ["runPreview", "checkLinks", "autoFixIssues", "schedule", "publish"]) {
      const start = editor.indexOf(`onClick={${action}}`, editor.indexOf("function ArticleEditor"));
      expect(start, action).toBeGreaterThan(-1);
      expect(editor.slice(start, start + 400), action).toContain('min-h-11');
    }
  });

  it("keeps editor GET authorization and publish readiness checks on server", () => {
    const read = backend.slice(backend.indexOf("export const getArticle"), backend.indexOf("export const transitionArticleStatus"));
    expect(read).toContain("requireSupabaseAuth");
    expect(read).toContain("assertAdmin");
    const write = backend.slice(backend.indexOf("export const upsertArticle"), backend.indexOf("export const deleteArticle"));
    expect(write).toContain("requireSupabaseAuth");
    expect(write).toContain("assertAdmin");
    expect(write).toContain('payload.status === "published"');
    expect(write).toContain('report.verdict === "block"');
  });
});