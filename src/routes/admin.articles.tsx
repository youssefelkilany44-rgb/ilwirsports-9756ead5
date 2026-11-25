import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  createFirstArticle,
  listArticles,
  logCreateFirstArticleAuthFailure,
  transitionArticleStatus,
} from "@/lib/admin-articles.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { AdminTabDiagnostics } from "@/components/admin/AdminTabDiagnostics";
import { SeoTabsQuickLinks } from "@/components/admin/SeoTabsQuickLinks";
import { AdminNavButton } from "@/components/admin/AdminNavButton";
import { AdminPager } from "@/components/admin/AdminPager";
import { AuthorProfilesManager } from "@/components/admin/AuthorProfilesManager";

export const Route = createFileRoute("/admin/articles")({
  beforeLoad: async ({ location }) => requireAdminSession("admin-articles", location.pathname),
  component: ArticlesRoute,
});

function ArticlesRoute() {
  // The list route is also the generated parent of /admin/articles/$id.
  // Without an Outlet, the matching editor stays hidden behind the list.
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return pathname === "/admin/articles" || pathname === "/admin/articles/"
    ? <ArticlesList />
    : <Outlet />;
}

type Status = "all" | "draft" | "scheduled" | "published" | "archived";
const FILTERS: Status[] = ["all", "draft", "scheduled", "published", "archived"];
const ARTICLES_PAGE_SIZE = 50;

type ErrorCategory =
  | "network"
  | "cors"
  | "timeout"
  | "server-5xx"
  | "auth"
  | "conflict"
  | "validation"
  | "unknown";

function categorizeError(message: string, statusCode: number | null): ErrorCategory {
  const m = (message || "").toLowerCase();
  if (statusCode === 401 || statusCode === 403 || /unauthor|forbidden|session/.test(m))
    return "auth";
  if (statusCode === 409 || /duplicate|conflict|23505/.test(m)) return "conflict";
  if (statusCode && statusCode >= 500) return "server-5xx";
  if (/timeout|timed out/.test(m)) return "timeout";
  if (/cors/.test(m)) return "cors";
  if (/failed to fetch|network|networkerror/.test(m)) return "network";
  if (statusCode === 400 || /invalid|validation/.test(m)) return "validation";
  return "unknown";
}

type CreateDiagnostic = {
  action: string;
  at: number;
  phase: "started" | "succeeded" | "failed" | "blocked";
  requestParams: Record<string, unknown>;
  statusCode: number | null;
  responseSummary: Record<string, unknown>;
  errorMessage: string | null;
  errorCategory: ErrorCategory | null;
  backendPayload?: unknown;
  timing: { startedAt: string; endedAt: string | null; durationMs: number | null };
  retryable: boolean;
  attemptCount: number;
};

function ArticlesList() {
  const fn = useServerFn(listArticles);
  const transitionFn = useServerFn(transitionArticleStatus);
  const createFirstFn = useServerFn(createFirstArticle);
  const logAuthFailFn = useServerFn(logCreateFirstArticleAuthFailure);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Status>("all");
  const [offset, setOffset] = useState(0);
  // 021 T030: one page per request, filtered by status on the server, with exact counts for every chip.
  const { data, isLoading, isFetching, dataUpdatedAt, error, refetch } = useQuery({
    queryKey: ["admin-articles-list", filter, offset],
    queryFn: () =>
      fn({ data: { ...(filter === "all" ? {} : { status: filter }), offset, limit: ARTICLES_PAGE_SIZE } }),
  });
  const [createDiagnostic, setCreateDiagnostic] = useState<CreateDiagnostic | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  const createBusyRef = useRef(false);
  // Stable idempotency key across retries of the same logical attempt.
  const attemptIdRef = useRef<string | null>(null);
  const attemptCountRef = useRef(0);
  const rows = (data?.rows ?? []) as any[];
  const counts = (data?.status_counts ?? {}) as Record<string, number>;

  async function transition(row: any, status: "draft" | "scheduled" | "published") {
    setTransitioningId(row.id);
    try {
      await transitionFn({ data: { id: row.id, status } });
      toast.success(`Article ${status}`);
      qc.invalidateQueries({ queryKey: ["admin-articles-list"] });
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setTransitioningId(null);
    }
  }

  async function runCreateFirstArticle(opts?: { retry?: boolean }) {
    const isRetry = !!opts?.retry;
    if (createBusyRef.current) {
      const now = new Date().toISOString();
      setCreateDiagnostic((prev) => ({
        action: "Create first article",
        at: Date.now(),
        phase: "blocked",
        requestParams: {
          requestedFrom: "/admin/articles",
          clientAttemptId: attemptIdRef.current,
          isRetry,
        },
        statusCode: 409,
        responseSummary: {
          duplicateBlocked: true,
          creditDeduction: { attempted: false, deducted: false },
        },
        errorMessage:
          "Duplicate create request blocked while the first request is still in progress.",
        errorCategory: "conflict",
        backendPayload: { code: "DUPLICATE_IN_FLIGHT" },
        timing: { startedAt: now, endedAt: now, durationMs: 0 },
        retryable: false,
        attemptCount: prev?.attemptCount ?? attemptCountRef.current,
      }));
      toast.warning("Duplicate create request blocked");
      return;
    }
    // Reuse attemptId across retries so the server can deduplicate.
    if (!isRetry || !attemptIdRef.current) {
      attemptIdRef.current = crypto.randomUUID();
      attemptCountRef.current = 0;
    }
    attemptCountRef.current += 1;
    const clientAttemptId = attemptIdRef.current!;
    const startedAt = new Date().toISOString();
    const startMs = performance.now();
    const requestParams = {
      source: "seo-articles-empty-state" as const,
      clientAttemptId,
      requestedFrom: "/admin/articles",
      retryOfAttemptId: isRetry ? clientAttemptId : null,
    };
    createBusyRef.current = true;
    setCreateBusy(true);
    setCreateDiagnostic({
      action: "Create first article",
      at: Date.now(),
      phase: "started",
      requestParams,
      statusCode: null,
      responseSummary: {
        state: isRetry ? "retry in progress" : "request started",
        creditDeduction: { attempted: false, deducted: false },
      },
      errorMessage: null,
      errorCategory: null,
      backendPayload: null,
      timing: { startedAt, endedAt: null, durationMs: null },
      retryable: false,
      attemptCount: attemptCountRef.current,
    });
    try {
      const result = await createFirstFn({ data: requestParams });
      const endedAt = new Date().toISOString();
      const durationMs = Math.round(performance.now() - startMs);
      const ok = result.ok;
      const errMsg = ok ? null : (result.error?.message ?? "Create first article failed");
      setCreateDiagnostic({
        action: "Create first article",
        at: Date.now(),
        phase: ok ? "succeeded" : "failed",
        requestParams,
        statusCode: result.statusCode,
        responseSummary: {
          ok,
          articleId: result.article?.id ?? null,
          slug: result.article?.slug ?? null,
          idempotentReplay: (result as any).idempotentReplay ?? false,
          auditLogged: result.auditLogged,
          auditError: result.auditError,
          creditDeduction: result.creditDeduction,
          traceId: result.traceId,
        },
        errorMessage: errMsg,
        errorCategory: ok ? null : categorizeError(errMsg ?? "", result.statusCode),
        backendPayload: result,
        timing: { startedAt, endedAt, durationMs },
        retryable: !ok && result.transient,
        attemptCount: attemptCountRef.current,
      });
      if (!ok) {
        toast.error(errMsg ?? "Create first article failed");
        return;
      }
      toast.success(
        (result as any).idempotentReplay
          ? "Loaded existing draft (idempotent)"
          : "First article draft created",
      );
      // Clear attemptId on success so the next click starts a fresh idempotency key.
      attemptIdRef.current = null;
      qc.invalidateQueries({ queryKey: ["admin-articles-list"] });
      navigate({ to: "/admin/articles/$id", params: { id: result.article!.id } });
    } catch (error: any) {
      const endedAt = new Date().toISOString();
      const durationMs = Math.round(performance.now() - startMs);
      const message = error?.message ?? "Network or CORS error while creating article";
      const statusCode = typeof error?.status === "number" ? error.status : null;
      const category = categorizeError(message, statusCode);
      const transient =
        category === "timeout" ||
        category === "network" ||
        category === "cors" ||
        category === "server-5xx";
      // Audit pathway for auth / pre-admin failures (session timeout, no session, back-nav 401).
      if (category === "auth" || category === "network" || category === "cors") {
        const reason =
          category === "auth"
            ? statusCode === 401
              ? "session-timeout"
              : "no-session"
            : category === "cors"
              ? "cors-error"
              : "network-error";
        try {
          await logAuthFailFn({
            data: {
              clientAttemptId,
              requestedFrom: "/admin/articles",
              reason: reason as any,
              statusCode,
              errorMessage: message,
            },
          });
        } catch {
          /* never block UI on audit */
        }
      }
      setCreateDiagnostic({
        action: "Create first article",
        at: Date.now(),
        phase: "failed",
        requestParams,
        statusCode,
        responseSummary: {
          ok: false,
          networkError: true,
          creditDeduction: { attempted: false, deducted: false },
        },
        errorMessage: message,
        errorCategory: category,
        backendPayload: { code: "CLIENT_NETWORK_ERROR", message, stack: error?.stack ?? null },
        timing: { startedAt, endedAt, durationMs },
        retryable: transient,
        attemptCount: attemptCountRef.current,
      });
      toast.error(message);
    } finally {
      createBusyRef.current = false;
      setCreateBusy(false);
    }
  }

  const totalCount = counts.all ?? 0;

  return (
    <div className="p-6 text-foreground">
      <SeoTabsQuickLinks current="/admin/articles" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">SEO Articles</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            City × Sport hubs published at{" "}
            <code className="text-foreground">/blog/&lt;slug&gt;</code>. Every published article
            must pass SEO Readiness ≥ 60.
          </p>
        </div>
        <AdminNavButton
          to="/admin/articles/$id"
          params={{ id: "new" }}
          pendingLabel="Opening editor…"
          className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          + New article
        </AdminNavButton>
      </div>

      <div className="mt-4"><AuthorProfilesManager /></div>
      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setFilter(s);
              setOffset(0);
              // Re-fetch fresh data when changing tabs so the chip click
              // never leaves the table looking stale or "dead".
              void refetch();
            }}
            className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
              filter === s
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card/40 text-muted-foreground hover:border-primary/60"
            }`}
          >
            {s} · {counts[s] ?? 0}
          </button>
        ))}
      </div>

      <AdminTabDiagnostics
        tabName="SEO Articles"
        filters={{ status: filter }}
        lastFetchedAt={dataUpdatedAt ? new Date(dataUpdatedAt) : null}
        hasData={rows.length > 0}
        visibleCount={rows.length}
        totalCount={totalCount}
        isFetching={isFetching}
        error={error}
        onReload={() => void refetch()}
      />

      {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}

      {data && (
        <AdminPager
          offset={offset}
          limit={ARTICLES_PAGE_SIZE}
          total={data.total}
          rowCount={rows.length}
          onPage={setOffset}
        />
      )}

      {data && totalCount === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card/40 p-8">
          <h2 className="font-display text-lg font-semibold">
            No articles yet — start the content engine
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Articles are the SEO surface for every Sport × Country × City hub. Create one draft,
            pick Sport / Country / City, then click{" "}
            <span className="text-foreground">AI draft</span> in the editor to generate body + FAQ.
            Use <span className="text-foreground">AI hero</span> for the cover image. Publish only
            when SEO Readiness scores ≥ 60.
          </p>
          <ol className="mt-4 space-y-2 text-sm text-muted-foreground">
            <li>
              <span className="mr-2 inline-block w-5 text-center text-primary">1</span>Click{" "}
              <span className="text-foreground">+ New article</span> and pick Sport / Country /
              City.
            </li>
            <li>
              <span className="mr-2 inline-block w-5 text-center text-primary">2</span>Use{" "}
              <span className="text-foreground">AI draft</span> to generate body + FAQ.
            </li>
            <li>
              <span className="mr-2 inline-block w-5 text-center text-primary">3</span>Run{" "}
              <span className="text-foreground">SEO Readiness</span> — fix any red checks.
            </li>
            <li>
              <span className="mr-2 inline-block w-5 text-center text-primary">4</span>Generate the{" "}
              <span className="text-foreground">AI hero</span> and{" "}
              <span className="text-foreground">Publish</span>.
            </li>
          </ol>
          <div className="mt-6 flex gap-2">
            <button
              type="button"
              onClick={() => void runCreateFirstArticle()}
              disabled={createBusy}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {createBusy ? "Creating…" : "Create first article"}
            </button>
            <AdminNavButton to="/admin/seo-insights" variant="secondary">
              View SEO Insights
            </AdminNavButton>
          </div>
          <CreateFirstArticleDiagnostics
            diagnostic={createDiagnostic}
            busy={createBusy}
            onRetry={() => void runCreateFirstArticle({ retry: true })}
          />
        </div>
      ) : data && rows.length === 0 ? (
        <div className="mt-8 rounded-xl border border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
          No <span className="capitalize text-foreground">{filter}</span> articles.{" "}
          {totalCount > 0 && (
            <button onClick={() => setFilter("all")} className="ml-1 text-primary hover:underline">
              Show all ({totalCount})
            </button>
          )}
        </div>
      ) : (
        <div
          data-admin-scroll-region
          role="region"
          aria-label="Articles table"
          tabIndex={0}
          className="mt-6 w-full overflow-x-auto rounded-xl border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <table className="min-w-max text-sm">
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
                <tr key={a.id} className="border-t border-border hover:bg-card/30">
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
                    <span
                      className={
                        "rounded px-2 py-0.5 text-xs capitalize " +
                        (a.status === "published"
                          ? "bg-emerald-500/15 text-muted-foreground"
                          : a.status === "scheduled"
                            ? "bg-amber-500/15 text-amber-200"
                            : a.status === "archived"
                              ? "bg-muted text-muted-foreground"
                              : "bg-card/60")
                      }
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="p-3 text-xs">{a.sport_slug ?? "—"}</td>
                  <td className="p-3 text-xs">{a.city ?? "—"}</td>
                  <td className="p-3 text-xs">{a.updated_at?.slice(0, 10)}</td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-2">
                      <Link
                        to="/admin/articles/$id"
                        params={{ id: a.id }}
                        className="inline-flex min-h-11 items-center rounded border border-border px-3 py-2 text-xs hover:border-primary"
                      >
                        Edit
                      </Link>
                      {a.status === "published" && a.slug && (
                        <a
                          href={`/blog/${encodeURIComponent(a.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View live article: ${a.title}`}
                          className="inline-flex min-h-11 items-center rounded border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-300"
                        >
                          View live
                        </a>
                      )}
                      {a.status !== "published" && (
                        <button
                          onClick={() => transition(a, "published")}
                          disabled={transitioningId === a.id}
                          aria-busy={transitioningId === a.id}
                          className="rounded border border-border px-2 py-1 text-xs hover:border-primary"
                        >
                          Publish
                        </button>
                      )}
                      {a.status === "published" && (
                        <button
                          onClick={() => transition(a, "draft")}
                          disabled={transitioningId === a.id}
                          aria-busy={transitioningId === a.id}
                          className="rounded border border-border px-2 py-1 text-xs hover:border-primary"
                        >
                          Unpublish
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CreateFirstArticleDiagnostics({
  diagnostic,
  busy,
  onRetry,
}: {
  diagnostic: CreateDiagnostic | null;
  busy: boolean;
  onRetry: () => void;
}) {
  const failed = diagnostic?.phase === "failed" || diagnostic?.phase === "blocked";
  return (
    <div className="mt-4 rounded-lg border border-border/70 bg-background/40 p-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold text-foreground">Create first article diagnostics</div>
          <div className="mt-0.5 text-muted-foreground">
            {diagnostic
              ? `${diagnostic.phase} · status ${diagnostic.statusCode ?? "pending"}`
              : "No click recorded yet."}
          </div>
        </div>
        <span
          className={
            "rounded-full border px-2 py-0.5 " +
            (failed
              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
              : diagnostic?.phase === "succeeded"
                ? "border-emerald-500/40 bg-emerald-500/10 text-muted-foreground"
                : "border-amber-500/40 bg-amber-500/10 text-amber-200")
          }
        >
          credits deducted:{" "}
          {(diagnostic?.responseSummary?.creditDeduction as any)?.deducted === true ? "yes" : "no"}
        </span>
      </div>
      {failed && (
        <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-500/10 p-2 text-rose-100">
          Request failed. No article-generation credits were used because the action did not
          complete successfully.
          {diagnostic?.errorCategory && (
            <div className="mt-1 text-[11px]">
              Category: <span className="font-mono text-rose-200">{diagnostic.errorCategory}</span>
              {" · "}attempt #{diagnostic.attemptCount}
              {diagnostic.timing.durationMs != null && (
                <> · took {diagnostic.timing.durationMs}ms</>
              )}
              {diagnostic.timing.endedAt && (
                <> · last at {new Date(diagnostic.timing.endedAt).toLocaleTimeString()}</>
              )}
            </div>
          )}
          {diagnostic?.errorMessage && (
            <div className="mt-1 font-mono text-[11px]">Exact error: {diagnostic.errorMessage}</div>
          )}
        </div>
      )}
      {!failed && (
        <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-amber-100">
          Credit safeguard: the draft is created first. Credits are not deducted unless a later AI
          generation request succeeds.
          {diagnostic?.responseSummary && (diagnostic.responseSummary as any).idempotentReplay && (
            <div className="mt-1 text-[11px]">
              Idempotent replay — same attempt key returned the existing draft, no duplicate
              created.
            </div>
          )}
        </div>
      )}
      {diagnostic && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <details open className="rounded-md border border-border/50 bg-card/30 p-2">
            <summary className="cursor-pointer font-medium text-foreground">Client timing</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(diagnostic.timing, null, 2)}
            </pre>
          </details>
          <details open className="rounded-md border border-border/50 bg-card/30 p-2">
            <summary className="cursor-pointer font-medium text-foreground">Request params</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(diagnostic.requestParams, null, 2)}
            </pre>
          </details>
          <details open className="rounded-md border border-border/50 bg-card/30 p-2">
            <summary className="cursor-pointer font-medium text-foreground">
              Response summary
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(
                { statusCode: diagnostic.statusCode, ...diagnostic.responseSummary },
                null,
                2,
              )}
            </pre>
          </details>
          <details open className="rounded-md border border-border/50 bg-card/30 p-2">
            <summary className="cursor-pointer font-medium text-foreground">
              Full backend error payload
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(diagnostic.backendPayload, null, 2)}
            </pre>
          </details>
        </div>
      )}
      {diagnostic?.retryable && (
        <button
          type="button"
          onClick={onRetry}
          disabled={busy}
          aria-busy={busy}
          className="mt-3 inline-flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />}
          {busy
            ? `Retrying (attempt #${(diagnostic.attemptCount ?? 0) + 1})…`
            : `Retry create (${diagnostic.errorCategory ?? "transient"})`}
        </button>
      )}
      {diagnostic && !diagnostic.retryable && diagnostic.phase === "failed" && (
        <div className="mt-3 text-[11px] text-muted-foreground">
          Not auto-retryable — {diagnostic.errorCategory ?? "unknown"} errors require manual
          investigation before re-submitting.
        </div>
      )}
    </div>
  );
}
