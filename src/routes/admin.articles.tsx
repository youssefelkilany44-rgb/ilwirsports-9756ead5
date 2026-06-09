import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { listArticles, upsertArticle } from "@/lib/admin-articles.functions";
import { requireAdminSession } from "@/lib/admin-guard";

export const Route = createFileRoute("/admin/articles")({
  beforeLoad: async ({ location }) =>
    requireAdminSession("admin-articles", location.pathname),
  component: ArticlesList,
});

type Status = "all" | "draft" | "scheduled" | "published" | "archived";
const FILTERS: Status[] = ["all", "draft", "scheduled", "published", "archived"];

function ArticlesList() {
  const fn = useServerFn(listArticles);
  const saveFn = useServerFn(upsertArticle);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-articles-list"],
    queryFn: () => fn(),
  });
  const [filter, setFilter] = useState<Status>("all");
  const rows = useMemo(
    () => (data ?? []).filter((a) => filter === "all" || a.status === filter),
    [data, filter],
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: (data ?? []).length };
    for (const a of data ?? []) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [data]);

  async function transition(row: any, status: "draft" | "scheduled" | "published") {
    try {
      await saveFn({
        data: {
          id: row.id,
          slug: row.slug,
          title: row.title,
          body_md: row.body_md ?? "",
          status,
          published_at:
            status === "published" ? new Date().toISOString() : row.published_at ?? null,
          featured: !!row.featured,
          faq: [],
        } as any,
      });
      toast.success(`Article ${status}`);
      qc.invalidateQueries({ queryKey: ["admin-articles-list"] });
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    }
  }

  return (
    <div className="p-6 text-foreground">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold">SEO Articles</h1>
        <Link
          to="/admin/articles/$id"
          params={{ id: "new" }}
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
        >
          New article
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
              filter === s
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card/40 text-muted-foreground hover:border-primary/60"
            }`}
          >
            {s} {typeof counts[s] === "number" ? `· ${counts[s]}` : ""}
          </button>
        ))}
      </div>

      {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}
      <div className="mt-6 overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-card/40 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Title</th>
              <th className="p-3">Status</th>
              <th className="p-3">Sport</th>
              <th className="p-3">City</th>
              <th className="p-3">Updated</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="border-t border-border">
                <td className="p-3">
                  <Link
                    to="/admin/articles/$id"
                    params={{ id: a.id }}
                    className="font-medium hover:underline"
                  >
                    {a.title}
                  </Link>
                  <div className="text-xs text-muted-foreground">/blog/{a.slug}</div>
                </td>
                <td className="p-3">
                  <span className="rounded bg-card/60 px-2 py-0.5 text-xs capitalize">
                    {a.status}
                  </span>
                </td>
                <td className="p-3 text-xs">{a.sport_slug ?? "—"}</td>
                <td className="p-3 text-xs">{a.city ?? "—"}</td>
                <td className="p-3 text-xs">{a.updated_at?.slice(0, 10)}</td>
                <td className="p-3 text-right">
                  <div className="inline-flex gap-2">
                    {a.status !== "published" && (
                      <button
                        onClick={() => transition(a, "published")}
                        className="rounded border border-border px-2 py-1 text-xs hover:border-primary"
                      >
                        Publish
                      </button>
                    )}
                    {a.status === "published" && (
                      <button
                        onClick={() => transition(a, "draft")}
                        className="rounded border border-border px-2 py-1 text-xs hover:border-primary"
                      >
                        Unpublish
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {data && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No articles in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
