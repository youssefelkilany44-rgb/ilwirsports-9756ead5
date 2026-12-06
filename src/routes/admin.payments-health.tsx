import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getVerificationStats } from "@/lib/payments-flow.functions";
import { evaluateVerificationAlerts } from "@/lib/payments-alerts.functions";
import { getHitpayRailHealth } from "@/lib/payment-debug.functions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw, Bell } from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";

export const Route = createFileRoute("/admin/payments-health")({
  head: () => ({ meta: [{ title: "Admin · Payments Health — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.payments-health.beforeLoad", location.pathname);
  },
  component: PaymentsHealthPage,
});

const WINDOWS = [
  { hours: 1, label: "1h" },
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
];

const SEVERITY_COLOR: Record<string, string> = {
  info: "text-mist",
  warn: "text-amber-400",
  error: "text-destructive",
};

function PaymentsHealthPage() {
  const { t } = useI18n();
  const stats = useServerFn(getVerificationStats);
  const evalAlerts = useServerFn(evaluateVerificationAlerts);
  const fetchRailHealth = useServerFn(getHitpayRailHealth);
  const [hours, setHours] = useState(24);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["verify-stats", hours],
    queryFn: () => stats({ data: { hours } }),
  });

  const { data: railHealth } = useQuery({
    queryKey: ["hitpay-rail-health"],
    queryFn: () => fetchRailHealth({}),
  });

  const evalMut = useMutation({
    mutationFn: (dryRun: boolean) => evalAlerts({ data: { dryRun } }),
    onSuccess: (res: any) => {
      if (!res.triggered.length) {
        toast.success("No alert thresholds breached");
      } else if (res.dryRun) {
        toast(`Dry-run: ${res.triggered.length} rule(s) would fire`, {
          description: res.triggered.map((t: any) => t.rule).join(", "),
        });
      } else {
        toast.success(`Fired ${res.delivered} alert(s)`);
        refetch();
      }
    },
    onError: (e: any) => toast.error("Alert evaluation failed", { description: e?.message }),
  });

  const buckets = (data?.stats ?? []) as Array<{
    kind: string;
    severity: string;
    total: number;
    sessions: number;
  }>;
  const recent = (data?.recent ?? []) as Array<{
    id: string;
    kind: string;
    severity: string;
    message: string | null;
    created_at: string;
    session_id: string | null;
    payment_id: string | null;
  }>;

  // Headline metrics
  const total = (k: string) =>
    buckets.filter((b) => b.kind === k).reduce((a, b) => a + Number(b.total), 0);
  const ocrStarted = total("ocr_started");
  const ocrFailed = total("ocr_failed");
  const ocrFailRate = ocrStarted ? Math.round((ocrFailed / ocrStarted) * 100) : 0;
  const fraudFlags = total("ai_flag") + total("tamper_flag");
  const dupes = total("duplicate_hash");

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">Admin</p>
          <h1 className="text-2xl font-bold text-pearl">Payments health</h1>
          <p className="text-sm text-mist">
            Verification events, OCR/flag rates, and alert posture.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-border bg-card p-1">
            {WINDOWS.map((w) => (
              <button
                key={w.hours}
                onClick={() => setHours(w.hours)}
                data-testid={`window-${w.label}`}
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider transition ${
                  hours === w.hours ? "bg-gradient-emerald text-onyx" : "text-mist hover:text-pearl"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => evalMut.mutate(true)} disabled={evalMut.isPending}>
            <Bell className="mr-1 h-3.5 w-3.5" /> Dry-run alerts
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => evalMut.mutate(false)}
            disabled={evalMut.isPending}
          >
            Run alerts
          </Button>
        </div>
      </header>

      {isLoading ? (
        <p className="text-mist">Loading…</p>
      ) : error ? (
        <p className="text-destructive">{(error as Error).message ?? "Failed to load stats"}</p>
      ) : (
        <>
          {/* HitPay Rail Configuration Health (Spec 011 T003) */}
          <section className="mb-6 rounded-2xl border border-border bg-card p-4" data-testid="hitpay-rail-health">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">Payment Rail 1</p>
                <h2 className="text-base font-bold text-pearl">HitPay Integration (Card / FPX / E-Wallet)</h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  railHealth?.ready
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                    : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                }`}
              >
                {railHealth?.ready ? "Rail Ready" : "Rail Degraded"}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist">Mode</p>
                <p className="mt-0.5 font-mono text-xs text-pearl uppercase">{railHealth?.mode ?? "sandbox"}</p>
                <p className="mt-1 text-[10px] text-mist">
                  {railHealth?.source === "vault"
                    ? "Source: Vault"
                    : railHealth?.source === "env"
                      ? "Source: Environment"
                      : "Source: not configured"}
                  {railHealth?.vaultPartial ? " · Vault pair incomplete" : ""}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist">API Key</p>
                <p className={`mt-0.5 text-xs font-medium ${railHealth?.hasApiKey ? "text-emerald-400" : "text-amber-400"}`}>
                  {railHealth?.hasApiKey ? "Configured" : "Absent"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist">API Salt</p>
                <p className={`mt-0.5 text-xs font-medium ${railHealth?.hasSalt ? "text-emerald-400" : "text-amber-400"}`}>
                  {railHealth?.hasSalt ? "Configured" : "Absent"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist">Checkout Posture</p>
                <p className="mt-0.5 text-xs text-pearl">
                  {railHealth?.ready ? "Accepting Payments" : "Fails Closed (Protected)"}
                </p>
              </div>
            </div>
            {/* FR-019-15: per-environment credential presence + shared-var warning */}
            {railHealth?.sharedVarsPresent && (
              <div
                className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2"
                data-testid="hitpay-shared-vars-warning"
              >
                <p className="text-xs font-semibold text-amber-300">{t("payments.health.sharedVarsTitle")}</p>
                <p className="mt-0.5 text-xs text-amber-200/80">{t("payments.health.sharedVarsBody")}</p>
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-2">
              {(["sandbox", "live"] as const).map((env) => {
                const p = railHealth?.environments?.[env];
                const presence = (ok: boolean | undefined) => (
                  <span className={ok ? "text-emerald-400" : "text-amber-400"}>
                    {ok ? t("payments.health.present") : t("payments.health.absent")}
                  </span>
                );
                return (
                  <div
                    key={env}
                    className="rounded-xl border border-border bg-onyx/40 p-3"
                    data-testid={`hitpay-env-${env}`}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-mist">
                      {env === "live" ? t("payments.health.liveEnv") : t("payments.health.sandboxEnv")}
                    </p>
                    <p className="mt-1 text-xs text-pearl">
                      {t("payments.health.key")}: {presence(p?.apiKey)}
                    </p>
                    <p className="text-xs text-pearl">
                      {t("payments.health.salt")}: {presence(p?.salt)}
                    </p>
                    <p className="text-xs text-pearl">
                      {t("payments.health.webhookSalt")}: {presence(p?.webhookSalt)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric label="OCR started" value={ocrStarted} />
            <Metric
              label="OCR failed"
              value={ocrFailed}
              sub={`${ocrFailRate}% fail rate`}
              tone={ocrFailRate >= 10 ? "warn" : "ok"}
            />
            <Metric
              label="Fraud flags"
              value={fraudFlags}
              sub="ai + tamper"
              tone={fraudFlags >= 5 ? "warn" : "ok"}
            />
            <Metric label="Duplicate hashes" value={dupes} tone={dupes > 0 ? "warn" : "ok"} />
          </section>

          <section className="mb-8 rounded-2xl border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-pearl">
                Event buckets
              </h2>
            </header>
            {buckets.length === 0 ? (
              <p className="px-4 py-6 text-center text-mist">No events in window.</p>
            ) : (
              <table className="w-full text-sm" data-testid="buckets-table">
                <thead className="text-left text-xs uppercase tracking-wider text-mist">
                  <tr>
                    <th className="px-4 py-2">Kind</th>
                    <th className="px-4 py-2">Severity</th>
                    <th className="px-4 py-2 text-right">Total</th>
                    <th className="px-4 py-2 text-right">Sessions</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.map((b) => (
                    <tr key={`${b.kind}-${b.severity}`} className="border-t border-border/50">
                      <td className="px-4 py-2 font-mono text-xs text-pearl">{b.kind}</td>
                      <td className={`px-4 py-2 ${SEVERITY_COLOR[b.severity] ?? ""}`}>
                        {b.severity}
                      </td>
                      <td className="px-4 py-2 text-right text-pearl">{b.total}</td>
                      <td className="px-4 py-2 text-right text-mist">{b.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card">
            <header className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-pearl">
                Recent events
              </h2>
              <span className="text-xs text-mist">
                last {Math.min(50, recent.length)} of window
              </span>
            </header>
            {recent.length === 0 ? (
              <p className="px-4 py-6 text-center text-mist">No recent events.</p>
            ) : (
              <ul className="divide-y divide-border/50" data-testid="recent-events">
                {recent.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 px-4 py-3">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 flex-shrink-0 ${SEVERITY_COLOR[e.severity] ?? ""}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-pearl">
                        <span className="font-mono text-xs text-mist">{e.kind}</span>
                        {e.message ? <span className="ml-2">{e.message}</span> : null}
                      </p>
                      <p className="mt-0.5 text-[11px] text-mist">
                        {new Date(e.created_at).toLocaleString()}
                        {e.session_id && (
                          <>
                            {" · "}
                            <Link
                              to="/sessions/$sessionId/payments"
                              params={{ sessionId: e.session_id }}
                              className="text-gold hover:underline"
                            >
                              session
                            </Link>
                          </>
                        )}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Metric({
  label,
  value,
  sub,
  tone = "ok",
}: {
  label: string;
  value: number;
  sub?: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={`rounded-2xl border bg-card p-4 ${
        tone === "warn" ? "border-amber-400/40" : "border-border"
      }`}
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">{label}</p>
      <p className="mt-1 text-2xl font-bold text-pearl">{value}</p>
      {sub && <p className="text-[11px] text-mist">{sub}</p>}
    </div>
  );
}
