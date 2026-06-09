import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getArticle, upsertArticle, deleteArticle } from "@/lib/admin-articles.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { SPORTS, COUNTRIES, citySlug } from "@/lib/seo-taxonomy";

export const Route = createFileRoute("/admin/articles/$id")({
  beforeLoad: async ({ location }) =>
    requireAdminSession("admin-article-edit", location.pathname),
  component: ArticleEditor,
});

const EMPTY = {
  id: undefined as string | undefined, slug: "", title: "", excerpt: "",
  body_md: "", hero_url: "", author_name: "", sport_slug: "", country_code: "",
  city: "", status: "draft" as "draft" | "published" | "archived",
  published_at: null as string | null,
};

function slugify(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function ArticleEditor() {
  const { id } = Route.useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getFn = useServerFn(getArticle);
  const saveFn = useServerFn(upsertArticle);
  const delFn = useServerFn(deleteArticle);
  const { data } = useQuery({
    queryKey: ["admin-article", id],
    queryFn: () => (isNew ? null : getFn({ data: { id } })),
    enabled: !isNew,
  });
  const [form, setForm] = useState(EMPTY);
  useEffect(() => { if (data) setForm({ ...EMPTY, ...(data as any) }); }, [data]);

  const set = (k: keyof typeof EMPTY) => (e: any) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    try {
      const payload: any = {
        ...form,
        excerpt: form.excerpt || null,
        hero_url: form.hero_url || null,
        author_name: form.author_name || null,
        sport_slug: form.sport_slug || null,
        country_code: form.country_code || null,
        city: form.city || null,
        published_at: form.published_at || null,
      };
      if (!payload.id) delete payload.id;
      const row = await saveFn({ data: payload });
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["admin-articles-list"] });
      if (row && isNew) navigate({ to: "/admin/articles/$id", params: { id: (row as any).id } });
    } catch (e: any) { toast.error(e.message); }
  }

  async function destroy() {
    if (!form.id || !confirm("Delete this article?")) return;
    try {
      await delFn({ data: { id: form.id } });
      toast.success("Deleted");
      navigate({ to: "/admin/articles" });
    } catch (e: any) { toast.error(e.message); }
  }

  return (
    <div className="mx-auto max-w-3xl p-6 text-foreground">
      <h1 className="font-display text-2xl font-bold">{isNew ? "New article" : "Edit article"}</h1>
      <div className="mt-6 space-y-4">
        <Field label="Title">
          <input className="input w-full" value={form.title}
            onChange={(e) => { const t = e.target.value; setForm((f) => ({ ...f, title: t, slug: f.slug || slugify(t) })); }} />
        </Field>
        <Field label="Slug"><input className="input w-full" value={form.slug} onChange={set("slug")} /></Field>
        <Field label="Excerpt"><textarea className="input w-full" rows={2} value={form.excerpt ?? ""} onChange={set("excerpt")} /></Field>
        <Field label="Hero image URL"><input className="input w-full" value={form.hero_url ?? ""} onChange={set("hero_url")} /></Field>
        <Field label="Author name"><input className="input w-full" value={form.author_name ?? ""} onChange={set("author_name")} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sport">
            <select className="input w-full" value={form.sport_slug ?? ""} onChange={set("sport_slug")}>
              <option value="">—</option>
              {SPORTS.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Country">
            <select className="input w-full" value={form.country_code ?? ""} onChange={set("country_code")}>
              <option value="">—</option>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="City">
            <input className="input w-full" value={form.city ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              onBlur={(e) => setForm((f) => ({ ...f, city: citySlug(e.target.value) || e.target.value }))} />
          </Field>
        </div>
        <Field label="Body (Markdown)"><textarea className="input w-full font-mono text-sm" rows={20} value={form.body_md} onChange={set("body_md")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            <select className="input w-full" value={form.status} onChange={set("status")}>
              <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
            </select>
          </Field>
          <Field label="Publish date (optional — schedule)">
            <input className="input w-full" type="datetime-local"
              value={form.published_at ? form.published_at.slice(0, 16) : ""}
              onChange={(e) => setForm((f) => ({ ...f, published_at: e.target.value ? new Date(e.target.value).toISOString() : null }))} />
          </Field>
        </div>
      </div>
      <div className="mt-6 flex items-center gap-3">
        <button onClick={save} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">Save</button>
        {!isNew && <button onClick={destroy} className="rounded-md border border-rose-500/40 px-4 py-2 text-sm text-rose-200">Delete</button>}
      </div>
      <style>{`.input{background:hsl(var(--card)/0.5);border:1px solid hsl(var(--border));border-radius:8px;padding:8px 12px;color:hsl(var(--foreground));}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs uppercase text-muted-foreground">{label}</span><div className="mt-1">{children}</div></label>;
}
