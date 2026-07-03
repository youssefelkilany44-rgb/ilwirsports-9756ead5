import { createFileRoute } from "@tanstack/react-router";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getStaffDiagnostics,
  verifyAdminAccess,
  getDataAccessChecks,
} from "@/lib/admin.functions";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

export const Route = createFileRoute("/admin/diagnostics")({
  head: () => ({ meta: [{ title: "Admin Diagnostics · ILWIR" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: DiagnosticsPage,
});

type Diag = Awaited<ReturnType<typeof getStaffDiagnostics>>;
type Verify = Awaited<ReturnType<typeof verifyAdminAccess>>;
type DataChecks = Awaited<ReturnType<typeof getDataAccessChecks>>;

function DiagnosticsPage() {
  const fetchDiag = useServerFn(getStaffDiagnostics);
  const fetchVerify = useServerFn(verifyAdminAccess);
  const fetchDataChecks = useServerFn(getDataAccessChecks);
  const [diag, setDiag] = useState<Diag | null>(null);
  const [verify, setVerify] = useState<Verify | null>(null);
  const [dataChecks, setDataChecks] = useState<DataChecks | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, dc] = await Promise.all([fetchDiag(), fetchDataChecks()]);
      setDiag(d);
      setDataChecks(dc);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load diagnostics");
    } finally {
      setLoading(false);
    }
  }, [fetchDiag, fetchDataChecks]);

  useEffect(() => {
    load();
  }, [load]);

  async function runVerify() {
    setVerifying(true);
    try {
      setVerify(await fetchVerify());
    } catch (e: any) {
      setError(e?.message ?? "Verification failed");
    } finally {
      setVerifying(false);
    }
  }

  async function rerunDataChecks() {
    setProbing(true);
    try {
      setDataChecks(await fetchDataChecks());
    } catch (e: any) {
      setError(e?.message ?? "Resource probe failed");
    } finally {
      setProbing(false);
    }
  }


  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 text-emerald-50">
      <AdminTabGuide
        title="Admin diagnostics"
        storageKey="diagnostics"
        summary="Run health checks across auth, RLS, role grants, and edge functions. Use this first when something feels broken end-to-end before digging into individual tabs."
        bullets={["Failures here usually indicate a config or migration drift, not a UI bug."]}
      />
      <header className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-emerald-300" /> Admin Diagnostics
          </h1>
          <p className="text-sm text-emerald-200/60 mt-1">
            Live snapshot of the signed-in admin session. Database is the source of truth.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-emerald-900/40 bg-black/40 px-3 py-1.5 text-sm text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Force refresh
        </button>
      </header>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {diag?.mismatch && (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm text-amber-100 flex gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold">Allow-listed admin email without DB admin role</p>
            <p className="mt-1 text-amber-100/80">
              {diag.email} is on the admin allow-list but does not have an <code>admin</code>{" "}
              role in <code>user_roles</code>. A role row has been auto-granted — refresh to confirm.
            </p>
          </div>
        </div>
      )}

      {diag && (
        <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80 mb-4">
            Current session
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <Row k="User ID" v={diag.userId} mono />
            <Row k="Email" v={diag.email ?? "—"} />
            <Row k="Current role" v={diag.primaryRole} />
            <Row k="All roles" v={diag.roles.join(", ") || "—"} />
            <Row
              k="Is Admin"
              v={diag.isAdmin ? "true" : "false"}
              tone={diag.isAdmin ? "ok" : "bad"}
            />
            <Row k="Auth provider" v={diag.authProvider} />
            <Row k="Last role sync" v={new Date(diag.lastSyncAt).toLocaleString()} />
            <Row k="Allow-listed" v={diag.allowlisted ? "yes" : "no"} />
          </dl>
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300/60 mb-2">
              Permission set ({diag.permissions.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {diag.permissions.length === 0 ? (
                <span className="text-xs text-emerald-200/40">No permissions resolved</span>
              ) : (
                diag.permissions.map((p) => (
                  <span
                    key={p}
                    className="rounded border border-emerald-900/40 bg-emerald-500/5 px-2 py-0.5 text-[11px] font-mono text-emerald-200"
                  >
                    {p}
                  </span>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
            Admin access verification
          </h2>
          <button
            onClick={runVerify}
            disabled={verifying}
            className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {verifying ? "Running…" : "Run verification"}
          </button>
        </div>
        {verify ? (
          <ul className="space-y-2">
            {verify.steps.map((s, i) => (
              <li
                key={i}
                className="flex items-start gap-3 rounded-lg border border-emerald-900/30 bg-black/30 p-3 text-sm"
              >
                {s.pass ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-emerald-50">{s.name}</p>
                  <p className="mt-0.5 text-xs text-emerald-200/60 break-words">{s.detail}</p>
                </div>
              </li>
            ))}
            <li
              className={`rounded-lg p-3 text-sm font-semibold ${
                verify.allPassed
                  ? "border border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                  : "border border-rose-400/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              Overall: {verify.allPassed ? "PASS" : "FAIL"}
            </li>
          </ul>
        ) : (
          <p className="text-sm text-emerald-200/50">
            Click <span className="text-emerald-200">Run verification</span> to walk through each access check.
          </p>
        )}
      </section>

      <section
        className="rounded-xl border border-emerald-900/30 bg-black/40 p-5"
        data-testid="data-access-checks"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80 flex items-center gap-2">
            <Database className="h-4 w-4" /> Data access checks
          </h2>
          <button
            onClick={rerunDataChecks}
            disabled={probing}
            className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {probing ? "Probing…" : "Re-run probes"}
          </button>
        </div>
        {!dataChecks ? (
          <p className="text-sm text-emerald-200/50">Loading resource probes…</p>
        ) : (
          <ul className="space-y-3">
            {dataChecks.probes.map((p) => (
              <li
                key={p.resource}
                data-testid={`probe-${p.resource}`}
                data-pass={p.pass ? "true" : "false"}
                data-code={p.code}
                className="rounded-lg border border-emerald-900/30 bg-black/30 p-3 text-sm"
              >
                <div className="flex items-center gap-2">
                  {p.pass ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-400" />
                  )}
                  <code className="font-mono text-emerald-100">{p.resource}</code>
                  <span
                    className={`ml-auto rounded px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider ${
                      p.pass
                        ? "bg-emerald-500/15 text-emerald-200"
                        : "bg-rose-500/15 text-rose-200"
                    }`}
                  >
                    {p.code}
                  </span>
                </div>
                <p className="mt-1 text-xs text-emerald-200/60 break-words">{p.detail}</p>
                <pre className="mt-2 overflow-x-auto rounded bg-black/50 p-2 text-[11px] font-mono text-emerald-200/80">
                  {p.sampleQuery}
                </pre>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(["anon", "authenticated", "service_role"] as const).map((role) => {
                    const privs = p.grants[role] ?? [];
                    return (
                      <div
                        key={role}
                        className="rounded border border-emerald-900/30 bg-black/40 p-2"
                      >
                        <p className="text-[10px] uppercase tracking-wider text-emerald-300/60">
                          {role}
                        </p>
                        <p className="mt-0.5 text-xs font-mono text-emerald-100">
                          {privs.length ? privs.sort().join(", ") : "—"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AdminRoutePings />
    </div>
  );
}

const ADMIN_ROUTE_REGISTRY: { path: string; label: string }[] = [
  { path: "/admin", label: "Overview" },
  { path: "/admin/article-clusters", label: "Article Clusters" },
  { path: "/admin/articles", label: "Articles" },
  { path: "/admin/entity-backfill", label: "Entity Backfill" },
  { path: "/admin/seo-insights", label: "SEO Insights" },
  { path: "/admin/seo-findings", label: "SEO Findings" },
  { path: "/admin/seo-audit", label: "SEO Audit" },
  { path: "/admin/seo-scan", label: "SEO Scan" },
  { path: "/admin/seo-hub-qa", label: "SEO Hub QA" },
  { path: "/admin/seo-dispatch", label: "SEO Dispatch" },
  { path: "/admin/support", label: "Support" },
  { path: "/admin/payments", label: "Payments" },
  { path: "/admin/payments-health", label: "Payments Health" },
  { path: "/admin/notifications", label: "Notifications" },
  { path: "/admin/orders", label: "Orders" },
  { path: "/admin/store", label: "Store" },
  { path: "/admin/sponsors", label: "Sponsors" },
  { path: "/admin/qr", label: "QR" },
];

type PingResult = {
  path: string;
  label: string;
  status: number;
  ok: boolean;
  ms: number;
  bytes: number;
  finalUrl: string;
  redirected: boolean;
  error?: string;
};

function AdminRoutePings() {
  const [results, setResults] = useState<PingResult[]>([]);
  const [running, setRunning] = useState(false);

  const runPings = useCallback(async () => {
    setRunning(true);
    const out: PingResult[] = [];
    await Promise.all(
      ADMIN_ROUTE_REGISTRY.map(async ({ path, label }) => {
        const t0 = performance.now();
        try {
          const res = await fetch(path, {
            method: "GET",
            credentials: "include",
            headers: { accept: "text/html" },
          });
          const text = await res.text();
          const finalPath = (() => {
            try { return new URL(res.url).pathname; } catch { return res.url; }
          })();
          out.push({
            path,
            label,
            status: res.status,
            ok: res.ok,
            ms: Math.round(performance.now() - t0),
            bytes: text.length,
            finalUrl: res.url,
            redirected: res.redirected || finalPath !== path,
          });
        } catch (e: any) {
          out.push({
            path,
            label,
            status: 0,
            ok: false,
            ms: Math.round(performance.now() - t0),
            bytes: 0,
            finalUrl: "",
            redirected: false,
            error: e?.message ?? String(e),
          });
        }
      }),
    );
    out.sort((a, b) => a.path.localeCompare(b.path));
    setResults(out);
    setRunning(false);
  }, []);

  useEffect(() => {
    runPings();
  }, [runPings]);

  const failing = results.filter((r) => !r.ok || r.redirected);

  return (
    <section className="rounded-xl border border-emerald-900/30 bg-black/40 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300/80">
          Admin route registry ({results.length})
        </h2>
        <button
          onClick={runPings}
          disabled={running}
          className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
        >
          {running ? "Pinging…" : "Re-ping all"}
        </button>
      </div>
      {failing.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100">
          {failing.length} route{failing.length === 1 ? "" : "s"} not OK or redirected — see details below.
        </div>
      )}
      <ul className="space-y-2">
        {results.map((r) => {
          const okGreen = r.ok && !r.redirected;
          return (
            <li
              key={r.path}
              data-testid={`route-ping-${r.path}`}
              data-ok={okGreen ? "true" : "false"}
              className="flex items-center gap-3 rounded-lg border border-emerald-900/30 bg-black/30 p-2.5 text-sm"
            >
              {okGreen ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-emerald-50">{r.label}</span>
                  <code className="font-mono text-[11px] text-emerald-200/70">{r.path}</code>
                </div>
                <div className="text-[11px] text-emerald-200/60 mt-0.5 break-all">
                  {r.error
                    ? `Error: ${r.error}`
                    : r.redirected && r.finalUrl
                      ? `Redirected → ${(() => { try { return new URL(r.finalUrl).pathname; } catch { return r.finalUrl; } })()}`
                      : `${(r.bytes / 1024).toFixed(1)} kB`}
                </div>
              </div>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${
                  okGreen
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "bg-rose-500/15 text-rose-200"
                }`}
              >
                {r.status || "ERR"}
              </span>
              <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-black/40 text-emerald-200/70">
                {r.ms} ms
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}


function Row({ k, v, mono, tone }: { k: string; v: string; mono?: boolean; tone?: "ok" | "bad" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-emerald-900/20 pb-2">
      <dt className="text-xs uppercase tracking-wider text-emerald-300/60">{k}</dt>
      <dd
        className={`text-sm text-right break-all ${mono ? "font-mono text-xs" : ""} ${
          tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-emerald-50"
        }`}
      >
        {v}
      </dd>
    </div>
  );
}
