import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listArticles } from "@/lib/admin-articles.functions";
import { requireAdminSession } from "@/lib/admin-guard";

export const Route = createFileRoute("/admin/articles")({
  beforeLoad: async ({ location }) =>
    requireAdminSession("admin-articles", location.pathname),
  component: ArticlesList,
});

function ArticlesList() {
  const fn = useServerFn(listArticles);
  const { data, isLoading } = useQuery({
    queryKey: ["admin-articles-list"],
    queryFn: () => fn(),
  });
  return (
    <div className="p-6 text-foreground">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">SEO Articles</h1>
        <Link to="/admin/articles/$id" params={{ id: "new" }}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">
          New article
        </Link>
      </div>
      {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}
      <div className="mt-6 overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-card/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Title</th><th className="p-3">Status</th><th className="p-3">Sport</th><th className="p-3">City</th><th className="p-3">Updated</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((a) => (
              <tr key={a.id} className="border-t border-border">
                <td className="p-3">
                  <Link to="/admin/articles/$id" params={{ id: a.id }} className="font-medium hover:underline">{a.title}</Link>
                  <div className="text-xs text-muted-foreground">/blog/{a.slug}</div>
                </td>
                <td className="p-3"><span className="rounded bg-card/60 px-2 py-0.5 text-xs">{a.status}</span></td>
                <td className="p-3 text-xs">{a.sport_slug ?? "—"}</td>
                <td className="p-3 text-xs">{a.city ?? "—"}</td>
                <td className="p-3 text-xs">{a.updated_at?.slice(0, 10)}</td>
              </tr>
            ))}
            {data && data.length === 0 && (
              <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No articles yet. Create your first.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
