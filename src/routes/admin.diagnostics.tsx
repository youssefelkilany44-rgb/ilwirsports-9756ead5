import { createFileRoute } from "@tanstack/react-router";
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
    </div>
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
