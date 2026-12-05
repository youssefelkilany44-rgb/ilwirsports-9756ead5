/**
 * /admin/seo-dispatch — ILWIR SEO Dispatch Diagnostics
 *
 * Phase-5 hardened:
 *   - Renders the workflow's declared inputs as typed fields (string /
 *     choice / boolean / number) with inline required + type validation
 *     before POSTing.
 *   - Forwards the CSRF token issued by GET as `x-csrf-token`.
 *   - Debug panel shows the full HTTP request + GitHub response
 *     metadata (status, scopes, rate-limit fields, GitHub request id).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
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

type InputSpec = {
  name: string;
  type: "string" | "boolean" | "number" | "choice" | string;
  required: boolean;
  description: string | null;
  default: unknown;
  options: string[] | null;
};

type Diag = {
  ok: boolean;
  env: {
    githubToken: boolean;
    githubRepository: boolean;
    repoSource: string | null;
    repoCurrent?: boolean;
    expectedRepo?: string;
    seoDispatchKey: boolean;
    seoDispatchKeyReason: string | null;
  };
  repo?: string;
  ref?: string;
  workflow?: string;
  githubAccessStatus?: number;
  githubApiReadable?: boolean;
  workflowOk?: boolean;
  dispatchOk?: boolean;
  allowedInputs?: string[];
  inputSchema?: InputSpec[];
  csrfToken?: string;
  throttle?: { limit: number; windowMs: number };
  github?: Record<string, unknown>;
  error?: string;
};

function Row({ ok, label, hint }: { ok: boolean; label: string; hint?: string | null }) {
  return (
    <div
      data-testid={`row-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className="flex items-start justify-between gap-3 border-b border-white/5 py-2 last:border-0"
    >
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

/** Validate one field against its declared spec. */
function fieldError(spec: InputSpec, value: string): string | null {
  if (spec.required && !value.length) return "required";
  if (!value.length) return null;
  if (spec.type === "boolean" && !["true", "false"].includes(value))
    return "must be 'true' or 'false'";
  if (spec.type === "number" && !/^-?\d+(\.\d+)?$/.test(value)) return "must be a number";
  if (spec.type === "choice" && spec.options && !spec.options.includes(value))
    return `must be one of: ${spec.options.join(", ")}`;
  return null;
}

function SeoDispatchPage() {
  const [diag, setDiag] = useState<Diag | null>(null);
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/public/seo-dispatch", {
        method: "GET",
        credentials: "same-origin",
      });
      const raw = (await r.json().catch(() => null)) as Partial<Diag> | null;
      // The endpoint can answer with an error body that has no `env` (401,
      // 403, 5xx). Normalise so the page renders an error state instead of
      // throwing on a missing env object (live crash, 2026-12-06).
      const j: Diag = {
        ok: false,
        ...(raw ?? {}),
        env: (raw?.env ?? {}) as Diag["env"],
        error: raw?.error ?? (r.ok ? undefined : `HTTP ${r.status}`),
      };
      setDiag(j);
      // Seed values with declared defaults so users only edit what matters.
      const seed: Record<string, string> = {};
      for (const s of j.inputSchema ?? []) {
        seed[s.name] = s.default == null ? "" : String(s.default);
      }
      setValues((prev) => ({ ...seed, ...prev }));
    } catch (e: any) {
      setDiag({ ok: false, env: {} as any, error: e?.message ?? "fetch failed" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const inputSchema = diag?.inputSchema ?? [];
  const fieldErrors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of inputSchema) {
      const err = fieldError(s, values[s.name] ?? "");
      if (err) out[s.name] = err;
    }
    return out;
  }, [inputSchema, values]);
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      // Strip empties — let the workflow's declared defaults apply.
      const payloadInputs: Record<string, string> = {};
      for (const [k, v] of Object.entries(values)) if (v?.length) payloadInputs[k] = v;
      const r = await fetch("/api/public/seo-dispatch", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "x-seo-dispatch-key": key,
          "x-csrf-token": diag?.csrfToken ?? "",
        },
        body: JSON.stringify({ inputs: payloadInputs }),
      });
      const headerMeta = {
        "content-type": r.headers.get("content-type"),
        "retry-after": r.headers.get("retry-after"),
      };
      setResult({
        httpStatus: r.status,
        httpHeaders: headerMeta,
        ...(await r.json().catch(() => ({}))),
      });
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
            Optional manual GitHub SEO test dispatch. The hourly Article Agent and daily
            Google URL-inspection monitor are separate scheduled server jobs; this button does not run them.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
          <RefreshCw className={loading ? "animate-spin" : ""} /> Refresh
        </Button>
      </header>

      <section className="rounded-xl border border-gold/20 bg-card p-4 shadow-lg">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-gold mb-2">
          Secrets &amp; Workflow
        </h2>
        {!diag ? (
          <div className="text-sm text-mist">Loading…</div>
        ) : (
          <>
            <Row
              ok={!!diag.githubApiReadable}
              label="GitHub API read access"
              hint={diag.githubAccessStatus
                ? `Credential configured: ${diag.env?.githubToken ? "yes" : "no"} · GitHub HTTP ${diag.githubAccessStatus}.`
                : "Token must allow reading the current repository and running Actions."}
            />
            <Row
              ok={!!diag.env?.repoCurrent}
              label="Current source repository"
              hint={diag.env?.repoSource
                ? `Configured ${diag.env?.repoSource}: ${diag.repo}; expected ${diag.env?.expectedRepo}`
                : `Set GITHUB_REPO to ${diag.env?.expectedRepo ?? "the current ILWIR repository"}`}
            />
            <Row
              ok={!!diag.env?.seoDispatchKey}
              label="SEO_DISPATCH_KEY"
              hint={diag.env?.seoDispatchKeyReason ?? "Custom shared secret (≥16 chars)"}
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

      <section role="note" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs leading-6 text-amber-100">
        <p className="font-semibold text-gold">Manual diagnostic, not the autonomous publisher</p>
        <p>
          This screen dispatches the repository's SEO tests workflow on demand. The scheduled
          content publisher and private Google inspection cron use their own recorded jobs.
          GitHub Actions also has a daily scheduled SEO-test run. These checks do not publish,
          edit articles, or guarantee Google indexing.
        </p>
        {diag && diag.env?.expectedRepo && !diag.env?.repoCurrent && (
          <p role="alert" className="mt-2">
            Repository mismatch: update the deployed GITHUB_REPO or GITHUB_REPOSITORY
            setting to {diag.env?.expectedRepo}. The older repository must not receive new dispatches.
          </p>
        )}
        {diag?.error && (
          <p role="alert" data-testid="diag-error" className="mt-2">
            Could not read dispatch diagnostics: {diag.error}. Use Refresh to retry.
          </p>
        )}
        {diag?.githubAccessStatus === 401 && (
          <p role="alert" className="mt-2">
            GitHub rejected the configured credential (HTTP 401). The existence of a token
            is not proof that it works; verify/rotate the server credential with Actions permissions.
          </p>
        )}
        {diag && !diag.error && !diag.env?.seoDispatchKey && (
          <p role="alert" className="mt-2">
            SEO_DISPATCH_KEY is absent or invalid. The manual dispatch remains disabled
            until a server-side shared secret is configured. Never paste it into public chat.
          </p>
        )}
      </section>

      <section
        data-testid="dispatch-section"
        className="rounded-xl border border-emerald-500/20 bg-card p-4 shadow-lg space-y-3"
      >
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-400">
          Test dispatch
        </h2>

        <div>
          <label className="text-[11px] uppercase tracking-wider text-mist">Dispatch key</label>
          <Input
            data-testid="dispatch-key"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="ilwir-seo-dispatch-…"
          />
        </div>

        {inputSchema.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[11px] uppercase tracking-wider text-mist">
              Workflow inputs (from {diag?.workflow} @ {diag?.ref})
            </div>
            {inputSchema.map((s) => {
              const err = fieldErrors[s.name];
              return (
                <div key={s.name} data-testid={`field-${s.name}`}>
                  <label className="text-[11px] text-pearl flex items-center gap-2">
                    <span className="font-mono">{s.name}</span>
                    <span className="text-mist">[{s.type}]</span>
                    {s.required && <span className="text-red-400">required</span>}
                  </label>
                  {s.type === "choice" && s.options ? (
                    <select
                      data-testid={`input-${s.name}`}
                      className="w-full rounded border border-white/10 bg-card p-2 text-sm text-pearl"
                      value={values[s.name] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [s.name]: e.target.value }))}
                    >
                      <option value="">(default)</option>
                      {s.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      data-testid={`input-${s.name}`}
                      value={values[s.name] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [s.name]: e.target.value }))}
                      placeholder={s.description ?? (s.default == null ? "" : String(s.default))}
                    />
                  )}
                  {err && (
                    <div data-testid={`err-${s.name}`} className="mt-1 text-[11px] text-red-400">
                      {err}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-mist">Workflow declares no inputs.</div>
        )}

        <Button
          data-testid="run-dispatch"
          onClick={test}
          disabled={busy || !key || hasFieldErrors || !diag?.csrfToken}
          className="bg-emerald-600 hover:bg-emerald-500"
        >
          <Rocket /> {busy ? "Dispatching…" : "TEST SEO DISPATCH"}
        </Button>

        {result && (
          <div
            data-testid="dispatch-result"
            data-ok={result.ok ? "true" : "false"}
            className="rounded-lg border border-white/10 bg-card p-3 text-xs"
          >
            {result.ok ? (
              <div data-testid="dispatch-success" className="text-emerald-400 font-medium">
                ✓ Workflow dispatched (attempts: {result.attempts})
              </div>
            ) : (
              <div data-testid="dispatch-error" className="text-red-400 font-medium">
                ✗ {result.error ?? `HTTP ${result.httpStatus}`}
                {result.stage && <span className="text-mist"> · stage: {result.stage}</span>}
              </div>
            )}
            {result.runUrl && (
              <div className="mt-2 text-pearl">
                Run:{" "}
                <a
                  data-testid="run-url"
                  className="text-gold underline"
                  href={result.runUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {result.runName ?? result.workflow} ·{" "}
                  <span data-testid="run-id">{result.runId}</span>
                </a>{" "}
                <span className="text-mist">({result.status})</span>
              </div>
            )}
            <button
              type="button"
              data-testid="toggle-debug"
              className="mt-2 text-mist underline hover:text-pearl"
              onClick={() => setShowDebug((v) => !v)}
            >
              {showDebug ? "Hide" : "Show"} debug
            </button>
            {showDebug && (
              <pre
                data-testid="debug-json"
                className="mt-2 overflow-auto rounded bg-card p-2 text-[10px] text-mist"
              >
                {JSON.stringify(result, null, 2)}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
