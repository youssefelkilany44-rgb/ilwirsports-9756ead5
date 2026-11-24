import {ArticleArtworkPolicy} from "@/components/admin/ArticleArtworkPolicy";
import {newArticleAuthor,linkedArticleAuthor} from "@/lib/article-author-identity";
import {FOUNDER_NAME} from "@/lib/seo-jsonld";
import {StoreShareDiagnostics} from "@/components/admin/StoreShareDiagnostics";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  getArticle,
  upsertArticle,
  deleteArticle,
  validateArticleLinks,
} from "@/lib/admin-articles.functions";
import { generateArticleDraft } from "@/lib/admin-articles-ai.functions";
import { previewArticleJsonLd } from "@/lib/admin-articles-preview.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { SPORTS, COUNTRIES, citySlug } from "@/lib/seo-taxonomy";
import { reportClientError } from "@/lib/error-reporter";
import {
  fillEmptyArticleMetadata,
  hasAuthoredArticleBody,
  mergeGeneratedIntoBlankArticle,
} from "@/lib/article-autofix-safe";

export const Route = createFileRoute("/admin/articles/$id")({
  beforeLoad: async ({ location }) => requireAdminSession("admin-article-edit", location.pathname),
  component: ArticleEditorRoute,
});

type Status = "draft" | "scheduled" | "published" | "archived";
type FaqItem = { q: string; a: string };

const EMPTY = {
  id: undefined as string | undefined,
  slug: "",
  title: "",
  excerpt: "",
  body_md: "",
  hero_url: "",
  author_name: "",
  sport_slug: "",
  country_code: "",
  city: "",
  status: "draft" as Status,
  published_at: null as string | null,
  featured: false,
  seo_title: "",
  meta_description: "",
  faq: [] as FaqItem[],
};

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function ArticleEditorRoute(){const {id}=Route.useParams();return <ArticleEditor key={id}/>;}

function ArticleEditor() {
  const { id } = Route.useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getFn = useServerFn(getArticle);
  const saveFn = useServerFn(upsertArticle);
  const delFn = useServerFn(deleteArticle);
  const aiFn = useServerFn(generateArticleDraft);
  const previewFn = useServerFn(previewArticleJsonLd);
  const linksFn = useServerFn(validateArticleLinks);
  const [preview, setPreview] = useState<{ ok: boolean; errors: string[]; graph: any } | null>(
    null,
  );
  const [previewBusy, setPreviewBusy] = useState(false);
  const [linkReport, setLinkReport] = useState<{
    score: number;
    verdict: "ok" | "warn" | "block";
    checks: {
      key: string;
      label: string;
      category: string;
      weight: number;
      ok: boolean;
      detail: string;
      fixHint?: string;
    }[];
    chain?: { key: string; label: string; ok: boolean }[];
    ok: string[];
    issues: { field: string; label: string; reason: string }[];
    valid: boolean;
  } | null>(null);
  const [linksBusy, setLinksBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [heroBusy, setHeroBusy] = useState(false);
  const [autoFixBusy, setAutoFixBusy] = useState(false);
  const [autoFixStep, setAutoFixStep] = useState<string>("");
  const [aiAngle, setAiAngle] = useState("");
  const [metadataDiff, setMetadataDiff] = useState<
    { field: string; before: string; after: string }[]
  >([]);

  async function autoFixIssues() {
    const hasBody = !isNew || hasAuthoredArticleBody(form);
    // A missing internal link or SEO field must NEVER replace authored prose.
    // The separate "Generate with AI (Manual)" action already exists for rewrites.
    if (!hasBody && (!form.sport_slug || !form.country_code || !form.city)) {
      toast.error("Pick sport, country, and city to generate a new draft");
      return;
    }
    setAutoFixBusy(true);
    try {
      let next = fillEmptyArticleMetadata(form);
      if (!hasBody) {
        setAutoFixStep("Preparing a new, unsaved AI draft…");
        const draft = await aiFn({
          data: {
            sport_slug: form.sport_slug,
            country_code: form.country_code,
            city: form.city,
            angle: aiAngle || undefined,
          },
        });
        next = mergeGeneratedIntoBlankArticle(next, draft);
      }

      // Preview the exact next snapshot; React's setForm does not update the
      // 'form' captured by this click handler, even after awaiting an AI call.
      setMetadataDiff(
        (["slug", "seo_title", "meta_description"] as const)
          .filter((field) => (form[field] ?? "") !== (next[field] ?? ""))
          .map((field) => ({ field, before: form[field] ?? "", after: next[field] ?? "" })),
      );
      setForm(next);
      setAutoFixStep("Checking the proposed SEO fields…");
      await checkLinksFor(next);
      if (hasBody) {
        toast.info(
          "Original article preserved. Review the empty metadata suggestions and SEO gaps, then save manually.",
        );
      } else {
        toast.success(
          "Draft suggestions ready in the editor. Verify facts and save manually; nothing was published.",
        );
      }
    } catch (e: any) {
      toast.error(e.message ?? "Auto-fix failed");
    } finally {
      setAutoFixBusy(false);
      setAutoFixStep("");
    }
  }

  async function runPreview() {
    if (!form.slug || !form.title) {
      toast.error("Slug + title required");
      return;
    }
    setPreviewBusy(true);
    try {
      const r = await previewFn({
        data: {
          slug: form.slug,
          title: form.title,
          excerpt: form.excerpt || null,
          hero_url: form.hero_url || null,
          author_name: form.author_name || null,
          published_at: form.published_at || null,
          faq: form.faq ?? [],
        },
      });
      setPreview(r);
      if (!r.ok) toast.error(`JSON-LD issues: ${r.errors.length}`);
      else toast.success("JSON-LD schema valid");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setPreviewBusy(false);
    }
  }

  const [heroStatus, setHeroStatus] = useState<string>("");
  const [heroJob, setHeroJob] = useState<{
    status: string | null;
    error: string | null;
    started_at: string | null;
  } | null>(null);

  async function generateHero(opts?: { confirm?: boolean }) {
    if (!form.slug) {
      toast.error("Save a slug first");
      return;
    }
    if (!form.id) {
      toast.error("Save the article first so the hero job can be tracked");
      return;
    }
    if (opts?.confirm) {
      const ok = window.confirm(
        heroJob?.status === "failed"
          ? "Re-run hero generation? Only this article's failed job will be retried. Duplicate concurrent generations are blocked server-side."
          : "Generate a new hero image? This calls the AI gateway and replaces the current hero on success.",
      );
      if (!ok) return;
    }
    setHeroBusy(true);
    setHeroStatus("Claiming job…");
    try {
      const { currentSession } = await import("@/lib/current-user");
      const sess = await currentSession();
      const token = sess?.access_token;
      if (!token) throw new Error("Not signed in");
      const auth = { Authorization: `Bearer ${token}` };
      const res = await fetch("/api/admin/generate-hero", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify({
          id: form.id,
          slug: form.slug,
          sport: SPORTS.find((s) => s.slug === form.sport_slug)?.name,
          city: form.city,
          country: COUNTRIES.find((c) => c.code === form.country_code)?.name,
          quality: form.featured ? "medium" : "low",
        }),
      });
      if (res.status === 409) {
        setHeroStatus("Already running — polling…");
      } else if (!res.ok) {
        const failure = await res.json().catch(() => null);
        throw new Error(
          failure?.message ||
            "Hero generation failed. Check the job status and retry after resolving the error.",
        );
      } else {
        setHeroStatus("Generating image…");
      }

      // Poll status until completed/failed (max ~90s).
      const started = Date.now();
      while (Date.now() - started < 90_000) {
        await new Promise((r) => setTimeout(r, 2500));
        const s = await fetch(`/api/admin/generate-hero?id=${form.id}`, { headers: auth });
        if (!s.ok) continue;
        const row = await s.json();
        if (row?.hero_job_status === "completed" && row.hero_url) {
          setForm((f) => ({ ...f, hero_url: row.hero_url }));
          toast.success("Hero image generated");
          setHeroStatus("");
          return;
        }
        if (row?.hero_job_status === "failed") {
          throw new Error(row.hero_job_error || "Hero generation failed");
        }
        setHeroStatus(`Generating image… (${Math.round((Date.now() - started) / 1000)}s)`);
      }
      throw new Error("Timed out waiting for hero image");
    } catch (e: any) {
      toast.error(e.message ?? "Hero generation failed");
      setHeroStatus("");
    } finally {
      setHeroBusy(false);
    }
  }

  async function aiGenerate() {
    if (
      hasAuthoredArticleBody(form) &&
      !window.confirm(
        "This will replace the current article body in the editor with a new AI suggestion. Your saved article will not change until you save it. Continue?",
      )
    )
      return;
    if (!form.sport_slug || !form.country_code || !form.city) {
      toast.error("Pick sport, country, and city first");
      return;
    }
    setAiBusy(true);
    try {
      const draft = await aiFn({
        data: {
          sport_slug: form.sport_slug,
          country_code: form.country_code,
          city: form.city,
          angle: aiAngle || undefined,
        },
      });
      setForm((f) => ({ ...f, ...draft, faq: draft.faq as FaqItem[] }));
      toast.success("Draft generated — review & publish");
    } catch (e: any) {
      toast.error(e.message ?? "Generation failed");
    } finally {
      setAiBusy(false);
    }
  }
  const { data } = useQuery({
    queryKey: ["admin-article", id],
    queryFn: () => (isNew ? null : getFn({ data: { id } })),
    enabled: !isNew,
  });
  const [form, setForm] = useState(()=>({...EMPTY,author_name:isNew?newArticleAuthor(undefined):""}));
  useEffect(() => {
    if (data) {
      const row = {
        ...data,
        faq: Array.isArray(data.faq)
          ? data.faq.filter((item): item is FaqItem =>
              Boolean(
                item &&
                typeof item === "object" &&
                "q" in item &&
                "a" in item &&
                typeof item.q === "string" &&
                typeof item.a === "string",
              ),
            )
          : [],
      };
      setForm({
        ...EMPTY,
        ...row,
        slug: row.slug ?? "",
        hero_url: row.hero_url ?? "",
        author_name: row.author_name ?? "",
        sport_slug: row.sport_slug ?? "",
        country_code: row.country_code ?? "",
        city: row.city ?? "",
        status:
          row.status === "scheduled" || row.status === "published" || row.status === "archived"
            ? row.status
            : "draft",
        excerpt: row.excerpt ?? "",
        seo_title: row.seo_title ?? "",
        meta_description: row.meta_description ?? "",
        faq: row.faq ?? [],
      });
    }
  }, [data]);

  useEffect(() => {
    if (!form.id) {
      setHeroJob(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { currentSession } = await import("@/lib/current-user");
        const sess = await currentSession();
        const token = sess?.access_token;
        if (!token) return;
        const s = await fetch(`/api/admin/generate-hero?id=${form.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        if (!s.ok) {
          setHeroJob({
            status: "unavailable",
            error: "Hero job status could not be loaded.",
            started_at: null,
          });
          return;
        }
        const row = await s.json();
        setHeroJob({
          status: row?.hero_job_status ?? null,
          error: row?.hero_job_error ?? null,
          started_at: row?.hero_job_started_at ?? null,
        });
      } catch {
        if (!cancelled) {
          setHeroJob({
            status: "unavailable",
            error: "Hero job status could not be loaded.",
            started_at: null,
          });
        }
        void reportClientError({
          source: "admin-article-hero-status",
          message: "Hero job status could not be loaded.",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [form.id, heroBusy]);

  const set = (k: keyof typeof EMPTY) => (e: any) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(overrides?: Partial<typeof EMPTY>) {
    const next = { ...form, ...(overrides ?? {}) };
    try {
      const payload: any = {
        ...next,
        excerpt: next.excerpt || null,
        hero_url: next.hero_url || null,
        author_name: next.author_name || null,
        sport_slug: next.sport_slug || null,
        country_code: next.country_code || null,
        city: next.city || null,
        published_at: next.published_at || null,
        seo_title: next.seo_title || null,
        meta_description: next.meta_description || null,
        faq: (next.faq ?? []).filter((f) => f.q.trim() && f.a.trim()),
      };
      if (!payload.id) delete payload.id;
      const row = await saveFn({ data: payload });
      setForm((f) => ({ ...f, ...(overrides ?? {}) }));
      toast.success(
        overrides?.status === "published"
          ? "Published"
          : overrides?.status === "scheduled"
            ? "Scheduled"
            : overrides?.status === "draft"
              ? "Saved as draft"
              : "Saved",
      );
      qc.invalidateQueries({ queryKey: ["admin-articles-list"] });
      if (row && isNew) navigate({ to: "/admin/articles/$id", params: { id: (row as any).id } });
    } catch (e: any) {
      const msg = String(e?.message ?? "Save failed");
      toast.error(msg.split("\n")[0], {
        description: msg.includes("\n") ? msg.split("\n").slice(1).join("\n") : undefined,
        duration: 8000,
      });
      try {
        const r = await linksFn({ data: readinessPayload(next) });
        setLinkReport(r);
      } catch {
        void reportClientError({
          source: "admin-article-link-readiness",
          message: "Article link readiness could not be checked after a failed save.",
        });
      }
    }
  }

  function readinessPayload(snapshot: typeof EMPTY = form) {
    return {
      id: snapshot.id ?? null,
      slug: snapshot.slug || null,
      title: snapshot.title || null,
      body_md: snapshot.body_md || null,
      hero_url: snapshot.hero_url || null,
      author_name: snapshot.author_name || null,
      faq: snapshot.faq ?? null,
      sport_slug: snapshot.sport_slug || null,
      country_code: snapshot.country_code || null,
      city: snapshot.city || null,
    };
  }

  async function checkLinksFor(snapshot: typeof EMPTY) {
    setLinksBusy(true);
    try {
      const r = await linksFn({ data: readinessPayload(snapshot) });
      setLinkReport(r);
      if (r.verdict === "ok") toast.success(`SEO Readiness ${r.score}/100`);
      else if (r.verdict === "warn") toast.warning(`SEO Readiness ${r.score}/100 — fixable issues`);
      else toast.error(`SEO Readiness ${r.score}/100 — publish blocked`);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLinksBusy(false);
    }
  }

  async function checkLinks() {
    await checkLinksFor(form);
  }

  function publish() {
    save({ status: "published", published_at: form.published_at || new Date().toISOString() });
  }
  function schedule() {
    if (!form.published_at) {
      toast.error("Set a publish date first");
      return;
    }
    if (new Date(form.published_at) <= new Date()) {
      toast.error("Publish date must be in the future");
      return;
    }
    save({ status: "scheduled" });
  }
  function saveDraft() {
    save({ status: "draft" });
  }
  function unpublish() {
    save({ status: "draft" });
  }

  async function destroy() {
    if (!form.id || !confirm("Delete this article?")) return;
    try {
      await delFn({ data: { id: form.id } });
      toast.success("Deleted");
      navigate({ to: "/admin/articles" });
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-6 text-foreground">
      <h1 className="font-display text-2xl font-bold">{isNew ? "New article" : "Edit article"}</h1>

      <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-muted-foreground">
              AI Draft Generator (Manual On-Demand)
            </div>
            <div className="text-xs text-muted-foreground">
              Pick sport + country + city below, then click generate on demand. No automated
              background cron runs.
            </div>
          </div>
          <button
            type="button"
            onClick={aiGenerate}
            disabled={aiBusy}
            className="rounded-md bg-emerald-500/20 px-4 py-2 text-sm font-medium text-foreground hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {aiBusy ? "Generating…" : "Generate with AI (Manual)"}
          </button>
        </div>
        <input
          className="input mt-3 w-full"
          placeholder="Optional angle (e.g. 'beginner guide', 'weekend pickup scene')"
          value={aiAngle}
          onChange={(e) => setAiAngle(e.target.value)}
        />
      </div>
      <div className="mt-6 space-y-4">
        <Field label="Title">
          <input
            className="input w-full"
            value={form.title}
            onChange={(e) => {
              const t = e.target.value;
              setForm((f) => ({ ...f, title: t, slug: f.slug || slugify(t) }));
            }}
          />
        </Field>
        <Field label="Slug">
          <input className="input w-full" value={form.slug} onChange={set("slug")} />
        </Field>
        <Field label="Excerpt">
          <textarea
            className="input w-full"
            rows={2}
            value={form.excerpt ?? ""}
            onChange={set("excerpt")}
          />
        </Field>
        <Field label="Hero image URL">
          <div className="flex gap-2">
            <input
              className="input w-full"
              value={form.hero_url ?? ""}
              onChange={set("hero_url")}
            />
            <button
              type="button"
              onClick={() => generateHero({ confirm: true })}
              disabled={heroBusy}
              className="shrink-0 rounded-md bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
            >
              {heroBusy ? "Generating…" : "AI hero"}
            </button>
          </div>
          {heroStatus && <div className="mt-1 text-[11px] text-amber-200/80">{heroStatus}</div>}
          {heroJob && heroJob.status && (
            <div
              className={
                "mt-2 rounded-md border px-2.5 py-1.5 text-[11px] " +
                (heroJob.status === "completed"
                  ? "border-emerald-500/30 bg-emerald-500/5 text-foreground"
                  : heroJob.status === "failed"
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-100"
                    : heroJob.status === "processing"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
                      : "border-border bg-card/40 text-muted-foreground")
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span>
                  Hero job: <span className="font-semibold">{heroJob.status}</span>
                  {heroJob.started_at && (
                    <span className="opacity-70">
                      {" "}
                      · {new Date(heroJob.started_at).toLocaleString()}
                    </span>
                  )}
                </span>
                {heroJob.status === "failed" && (
                  <button
                    type="button"
                    onClick={() => generateHero({ confirm: true })}
                    disabled={heroBusy}
                    className="rounded-md bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
                  >
                    Re-run failed job
                  </button>
                )}
                {heroJob.status === "processing" && (
                  <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-100">
                    Concurrent re-runs blocked
                  </span>
                )}
              </div>
              {heroJob.error && <div className="mt-0.5 opacity-90">→ {heroJob.error}</div>}
            </div>
          )}
        </Field>
        {form.id&&<ArticleArtworkPolicy id={form.id} onApplied={hero=>setForm(f=>({...f,hero_url:hero??""}))}/>}
        {form.slug&&form.status==="published"&&<StoreShareDiagnostics kind="article" slug={form.slug}/>}
        <Field label="Author name">
          <div className="mb-2 flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm" onClick={()=>setForm(f=>({...f,author_name:FOUNDER_NAME}))}>Use Yusuf Hatem</button>
            <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm" onClick={()=>setForm(f=>({...f,author_name:"ILWIR Editorial"}))}>Use ILWIR Editorial</button>
          </div>
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            {linkedArticleAuthor(form.author_name).avatar&&<img src={linkedArticleAuthor(form.author_name).avatar!} alt="" className="h-8 w-8 rounded-full object-cover"/>}
            {linkedArticleAuthor(form.author_name).href?<a className="underline" href={linkedArticleAuthor(form.author_name).href!} target="_blank" rel="noopener noreferrer">Preview {linkedArticleAuthor(form.author_name).name}'s profile</a>:<span>Independent contributor — no verified profile linked.</span>}
          </div>
          <p className="mb-2 text-xs text-muted-foreground">Choose the actual responsible author. Use editorial attribution for unconfirmed AI-only work; existing contributors are never silently reassigned.</p>
          <input
            className="input w-full"
            value={form.author_name ?? ""}
            onChange={set("author_name")}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Article focus">
            <select
              className="input w-full"
              value={form.sport_slug ?? ""}
              onChange={set("sport_slug")}
            >
              <option value="">— Choose focus —</option>
              <option value="guide">Player guide · all sports</option>
              <option value="store">Store · product article</option>
              {SPORTS.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Country">
            <select
              className="input w-full"
              value={form.country_code ?? ""}
              onChange={set("country_code")}
            >
              <option value="">—</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="City">
            <input
              className="input w-full"
              value={form.city ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              onBlur={(e) =>
                setForm((f) => ({ ...f, city: citySlug(e.target.value) || e.target.value }))
              }
            />
          </Field>
        </div>
        <Field label="Body (Markdown)">
          <textarea
            className="input w-full font-mono text-sm"
            rows={20}
            value={form.body_md}
            onChange={set("body_md")}
          />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Status">
            <select className="input w-full" value={form.status} onChange={set("status")}>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </Field>
          <Field label="Publish date (used for Scheduled / future Published)">
            <input
              className="input w-full"
              type="datetime-local"
              value={form.published_at ? form.published_at.slice(0, 16) : ""}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  published_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                }))
              }
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.featured}
            onChange={(e) => setForm((f) => ({ ...f, featured: e.target.checked }))}
          />
          <span>Featured</span>
        </label>
        <Field label="SEO Title (overrides title in <head>)">
          <input
            className="input w-full"
            maxLength={200}
            value={form.seo_title ?? ""}
            onChange={set("seo_title")}
          />
        </Field>
        <Field label="Meta Description">
          <textarea
            className="input w-full"
            rows={2}
            maxLength={320}
            value={form.meta_description ?? ""}
            onChange={set("meta_description")}
          />
        </Field>
        <FaqEditor faq={form.faq ?? []} onChange={(faq) => setForm((f) => ({ ...f, faq }))} />
      </div>
      {metadataDiff.length > 0 && (
        <section
          aria-label="Proposed metadata changes"
          className="mt-5 space-y-3 border-t border-border pt-4"
        >
          <h2 className="text-sm font-semibold text-foreground">Unsaved metadata suggestions</h2>
          {metadataDiff.map((change) => (
            <div key={change.field} className="break-words text-sm">
              <p className="font-semibold text-foreground">
                {change.field === "slug"
                  ? "Page address"
                  : change.field === "seo_title"
                    ? "Search title"
                    : "Search description"}
              </p>
              <p className="text-muted-foreground">Before: {change.before || "Empty"}</p>
              <p className="text-foreground">Suggested: {change.after || "Empty"}</p>
            </div>
          ))}
        </section>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <button
          onClick={saveDraft}
          className="min-h-11 rounded-md border border-border px-4 py-2 text-sm"
        >
          Save draft
        </button>
        <button
          onClick={runPreview}
          disabled={previewBusy}
          className="min-h-11 rounded-md border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-sm text-foreground disabled:opacity-50"
        >
          {previewBusy ? "Checking…" : "Preview JSON-LD"}
        </button>
        <button
          onClick={checkLinks}
          disabled={linksBusy}
          className="min-h-11 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm text-muted-foreground disabled:opacity-50"
        >
          {linksBusy ? "Scoring…" : "SEO Readiness"}
        </button>
        <button
          onClick={autoFixIssues}
          disabled={autoFixBusy || aiBusy || heroBusy}
          title={
            hasAuthoredArticleBody(form)
              ? "Preserves your article and fills only empty SEO metadata. Review before saving."
              : "Prepares unsaved AI draft suggestions for an empty article. Review before saving."
          }
          className="min-h-11 rounded-md border border-fuchsia-500/40 bg-fuchsia-500/10 px-4 py-2 text-sm text-fuchsia-200 disabled:opacity-50"
        >
          {autoFixBusy
            ? autoFixStep || "Preparing…"
            : hasAuthoredArticleBody(form)
              ? "Fill empty SEO fields"
              : "Generate draft suggestions"}
        </button>
        <button
          onClick={schedule}
          className="min-h-11 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-200"
        >
          Schedule
        </button>
        <button
          onClick={publish}
          className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
        >
          Publish now
        </button>
        {form.status === "published" && (
          <button
            onClick={unpublish}
            className="min-h-11 rounded-md border border-border px-4 py-2 text-sm"
          >
            Unpublish
          </button>
        )}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          Status:{" "}
          <span className="rounded-full border border-border px-2 py-0.5 capitalize">
            {form.status}
          </span>
        </div>
        {!isNew && (
          <button
            onClick={destroy}
            className="min-h-11 rounded-md border border-rose-500/40 px-4 py-2 text-sm text-rose-200"
          >
            Delete
          </button>
        )}
      </div>
      {preview && (
        <div className="mt-4 rounded-xl border border-border bg-card/40 p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">
              JSON-LD preview{" "}
              {preview.ok ? (
                <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs text-muted-foreground">
                  VALID
                </span>
              ) : (
                <span className="ml-2 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs text-rose-200">
                  {preview.errors.length} issue(s)
                </span>
              )}
            </div>
            <button onClick={() => setPreview(null)} className="text-xs text-muted-foreground">
              close
            </button>
          </div>
          {preview.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-rose-300">
              {preview.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
          <pre className="mt-3 max-h-[400px] overflow-auto rounded-md bg-card p-3 text-[11px] leading-snug text-foreground">
            {JSON.stringify(preview.graph, null, 2)}
          </pre>
        </div>
      )}
      {linkReport && (
        <div className="mt-4 rounded-xl border border-border bg-card/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={
                  "flex h-14 w-14 items-center justify-center rounded-full text-lg font-bold " +
                  (linkReport.verdict === "ok"
                    ? "bg-emerald-500/20 text-muted-foreground"
                    : linkReport.verdict === "warn"
                      ? "bg-amber-500/20 text-amber-200"
                      : "bg-rose-500/20 text-rose-200")
                }
              >
                {linkReport.score}
              </div>
              <div>
                <div className="text-sm font-semibold">SEO Readiness</div>
                <div className="text-xs text-muted-foreground">
                  {linkReport.verdict === "ok" && "Score ≥ 80 — publish allowed."}
                  {linkReport.verdict === "warn" &&
                    "Score 60–79 — fixable issues, publish still allowed."}
                  {linkReport.verdict === "block" &&
                    "Score < 60 — publish blocked until issues are fixed."}
                </div>
              </div>
            </div>
            <button onClick={() => setLinkReport(null)} className="text-xs text-muted-foreground">
              close
            </button>
          </div>

          {linkReport.chain && linkReport.chain.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
              {linkReport.chain.map((n, i) => (
                <span key={n.key} className="flex items-center gap-1.5">
                  <span
                    className={
                      "rounded-md border px-2 py-1 " +
                      (n.ok
                        ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
                        : "border-rose-500/40 bg-rose-500/10 text-rose-100")
                    }
                  >
                    {n.ok ? "✓" : "✗"} {n.label}
                  </span>
                  {i < linkReport.chain!.length - 1 && (
                    <span className="text-muted-foreground">→</span>
                  )}
                </span>
              ))}
            </div>
          )}

          {(["graph", "links", "content", "authority"] as const).map((cat) => {
            const items = linkReport.checks.filter((c) => c.category === cat);
            if (items.length === 0) return null;
            const catLabel = {
              graph: "Knowledge Graph",
              links: "Internal Links",
              content: "Content Quality",
              authority: "Authority Signals",
            }[cat];
            return (
              <div key={cat} className="mt-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {catLabel}
                </div>
                <ul className="mt-1.5 space-y-1.5 text-xs">
                  {items.map((c) => (
                    <li
                      key={c.key}
                      className={
                        "rounded-md border p-2 " +
                        (c.ok
                          ? "border-emerald-500/30 bg-emerald-500/5 text-foreground"
                          : "border-rose-500/30 bg-rose-500/10 text-rose-100")
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {c.ok ? "✓" : "✗"} <span className="font-semibold">{c.label}</span>
                        </span>
                        <span className="text-[10px] opacity-70">+{c.weight}</span>
                      </div>
                      <div className="mt-0.5 opacity-80">{c.detail}</div>
                      {!c.ok && c.fixHint && (
                        <div className="mt-0.5 text-[11px] opacity-90">→ {c.fixHint}</div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <style>{`.input{background:hsl(var(--card)/0.5);border:1px solid hsl(var(--border));border-radius:8px;padding:8px 12px;color:hsl(var(--foreground));}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs uppercase text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function FaqEditor({ faq, onChange }: { faq: FaqItem[]; onChange: (faq: FaqItem[]) => void }) {
  const list = faq ?? [];
  const update = (i: number, patch: Partial<FaqItem>) =>
    onChange(list.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase text-muted-foreground">FAQ</span>
        <button
          type="button"
          className="text-xs text-primary"
          onClick={() => onChange([...list, { q: "", a: "" }])}
        >
          + Add
        </button>
      </div>
      {list.map((item, i) => (
        <div key={i} className="rounded-md border border-border p-3 space-y-2">
          <input
            className="input w-full"
            placeholder="Question"
            value={item.q}
            onChange={(e) => update(i, { q: e.target.value })}
          />
          <textarea
            className="input w-full"
            rows={2}
            placeholder="Answer"
            value={item.a}
            onChange={(e) => update(i, { a: e.target.value })}
          />
          <button
            type="button"
            className="text-xs text-rose-300"
            onClick={() => onChange(list.filter((_, idx) => idx !== i))}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
