/**
 * /admin/seo-dispatch — ILWIR SEO Dispatch Diagnostics
 *
 * Hits GET /api/public/seo-dispatch for a server-side readout of which
 * env vars are wired (GITHUB_TOKEN, GITHUB_REPOSITORY or GITHUB_REPO,
 * SEO_DISPATCH_KEY), whether the repo + workflow are reachable, and
 * whether `workflow_dispatch` is declared. A "Test SEO dispatch" button
 * POSTs the same endpoint and renders the run URL + raw GitHub response
 * inside a collapsible debug panel.
 *
 * Obsidian black / emerald / metallic gold per the ILWIR admin tone.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, RefreshCw, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/admin/seo-dispatch")({
  head: () => ({
    meta: [
      { title: "SEO Dispatch · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SeoDispatchPage,
});

type Diag = {
  ok: boolean;
  env: {
    githubToken: boolean;
    githubRepository: boolean;
    repoSource: string | null;
    seoDispatchKey: boolean;
    seoDispatchKeyReason: string | null;
  };
  repo?: string;
  ref?: string;
  workflow?: string;
  workflowOk?: boolean;
  dispatchOk?: boolean;
  allowedInputs?: string[];
  github?: Record<string, unknown>;
  error?: string;
};

function Row({ ok, label, hint }: { ok: boolean; label: string; hint?: string | null }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 py-2 last:border-0">
      <div className="text-sm text-pearl">
        {label}
        {hint && <div className="text-[11px] text-mist">{hint}</div>}
      </div>
      {ok ? (
        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-medium">
          <CheckCircle2 className="size-4" /> Connected
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-red-400 text-xs font-medium">
          <XCircle className="size-4" /> Missing
        </span>
      )}
    </div>
  );
}

function SeoDispatchPage() {
  const [diag, setDiag] = useState<Diag | null>(null);
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState("");
  const [only, setOnly] = useState("/sports-malaysia,/blog");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/public/seo-dispatch", { method: "GET" });
      setDiag(await r.json());
    } catch (e: any) {
      setDiag({ ok: false, env: {} as any, error: e?.message ?? "fetch failed" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch("/api/public/seo-dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-seo-dispatch-key": key },
        body: JSON.stringify({ inputs: only ? { only } : {} }),
      });
      setResult({ httpStatus: r.status, ...(await r.json().catch(() => ({}))) });
    } catch (e: any) {
      setResult({ ok: false, error: e?.message ?? "network error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gold tracking-tight">SEO Dispatch</h1>
          <p className="text-xs text-mist">
            Verify GitHub credentials, workflow trigger, and dispatch the SEO scan.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
      </header>

      <section className="rounded-xl border border-gold/20 bg-black/60 p-4 shadow-lg">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-gold mb-2">
          Secrets & Workflow
        </h2>
        {!diag ? (
          <div className="text-sm text-mist">Loading…</div>
        ) : (
          <>
            <Row
              ok={diag.env?.githubToken}
              label="GITHUB_TOKEN"
              hint="Personal access / fine-grained token with actions:write"
            />
            <Row
              ok={diag.env?.githubRepository}
              label="Repository env"
              hint={
                diag.env?.repoSource
                  ? `Resolved from ${diag.env.repoSource} → ${diag.repo}`
                  : "Set GITHUB_REPOSITORY or GITHUB_REPO to owner/name"
              }
            />
            <Row
              ok={diag.env?.seoDispatchKey}
              label="SEO_DISPATCH_KEY"
              hint={
                diag.env?.seoDispatchKeyReason ??
                "Custom shared secret (≥16 chars), e.g. ilwir-seo-dispatch-2026-emerald-gold"
              }
            />
            <Row
              ok={!!diag.workflowOk}
              label="Workflow file"
              hint={diag.workflow ? `${diag.workflow} @ ${diag.ref}` : null}
            />
            <Row
              ok={!!diag.dispatchOk}
              label="workflow_dispatch trigger"
              hint={
                diag.allowedInputs?.length
                  ? `Declared inputs: ${diag.allowedInputs.join(", ")}`
                  : "No inputs declared"
              }
            />
          </>
        )}
      </section>

      <section className="rounded-xl border border-emerald-500/20 bg-black/60 p-4 shadow-lg space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-400">
          Test dispatch
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-mist">
              Dispatch key
            </label>
            <Input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="ilwir-seo-dispatch-…"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-mist">
              only= allowlist
            </label>
            <Input
              value={only}
              onChange={(e) => setOnly(e.target.value)}
              placeholder="/sports-malaysia,/blog,/tournament/*,/u/*"
            />
          </div>
        </div>
        <Button onClick={test} disabled={busy || !key} className="bg-emerald-600 hover:bg-emerald-500">
          <Rocket /> {busy ? "Dispatching…" : "TEST SEO DISPATCH"}
        </Button>

        {result && (
          <div className="rounded-lg border border-white/10 bg-black/40 p-3 text-xs">
            {result.ok ? (
              <div className="text-emerald-400 font-medium">
                ✓ Workflow dispatched (attempts: {result.attempts})
              </div>
            ) : (
              <div className="text-red-400 font-medium">
                ✗ {result.error ?? `HTTP ${result.httpStatus}`}
              </div>
            )}
            {result.runUrl && (
              <div className="mt-2 text-pearl">
                Run:{" "}
                <a
                  className="text-gold underline"
                  href={result.runUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {result.runName ?? result.workflow} · {result.runId}
                </a>{" "}
                <span className="text-mist">({result.status})</span>
              </div>
            )}
            <button
              type="button"
              className="mt-2 text-mist underline hover:text-pearl"
              onClick={() => setShowDebug((v) => !v)}
            >
              {showDebug ? "Hide" : "Show"} debug
            </button>
            {showDebug && (
              <pre className="mt-2 overflow-auto rounded bg-black/60 p-2 text-[10px] text-mist">
                {JSON.stringify(result, null, 2)}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
