import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import {
  checkOnboardingForUser,
  checkDataApiGrants,
} from "@/lib/admin/onboarding-diagnostics.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2, XCircle, AlertTriangle, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/onboarding-diagnostics")({
  head: () => ({
    meta: [
      { title: "Onboarding Diagnostics · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: Page,
});

function Page() {
  const grantsFn = useServerFn(checkDataApiGrants);
  const grants = useQuery({
    queryKey: ["admin", "data-api-grants"],
    queryFn: () => grantsFn(),
  });

  const checkFn = useServerFn(checkOnboardingForUser);
  const [userId, setUserId] = useState("");
  const probe = useMutation({
    mutationFn: (uid?: string) => checkFn({ data: { userId: uid || undefined } }),
  });

  return (
    <div className="p-6 md:p-10 space-y-8">
      <header>
        <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-300/60">Diagnostics</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-emerald-50 md:text-3xl">
          Onboarding & Data API
        </h1>
        <p className="mt-1 text-sm text-emerald-200/50">
          Explains <em>why</em> a user might be redirected to <code>/onboarding</code>, and verifies
          that required tables are reachable through the Data API.
        </p>
      </header>

      {/* Onboarding probe */}
      <section className="rounded-2xl border border-emerald-900/40 bg-black/40 p-6">
        <h2 className="font-display text-lg font-bold text-emerald-50">Probe a user</h2>
        <p className="mt-1 text-xs text-emerald-200/50">
          Leave empty to probe yourself, or paste any user UUID.
        </p>
        <div className="mt-4 flex gap-2">
          <Input
            placeholder="user UUID (optional)"
            value={userId}
            onChange={(e) => setUserId(e.target.value.trim())}
            className="bg-black/40 border-emerald-900/40 text-emerald-50"
          />
          <Button
            onClick={() => probe.mutate(userId)}
            disabled={probe.isPending}
            className="bg-emerald-500 text-black hover:bg-emerald-400"
          >
            {probe.isPending ? "Probing…" : "Probe"}
          </Button>
        </div>

        {probe.data && (
          <div className="mt-5 space-y-3 text-sm">
            <Row label="Target user" value={probe.data.target_user_id} mono />
            <Row label="Query" value={probe.data.query} mono />
            <Row label="Duration" value={`${probe.data.duration_ms} ms`} />
            <Row
              label="Row found?"
              value={probe.data.row_found ? "Yes" : "No"}
              tone={probe.data.row_found ? "good" : "bad"}
            />
            <Row
              label="onboarded value"
              value={String(probe.data.row?.onboarded ?? "null")}
              tone={probe.data.row?.onboarded ? "good" : "warn"}
            />
            <Row label="Effective onboarded" value={String(probe.data.effective_onboarded)} />
            <Row
              label="Will redirect to /onboarding?"
              value={probe.data.will_redirect_to_onboarding ? "YES" : "no"}
              tone={probe.data.will_redirect_to_onboarding ? "bad" : "good"}
            />
            {probe.data.error && (
              <Row label="Error" value={JSON.stringify(probe.data.error)} tone="bad" mono />
            )}
            <div className="rounded-lg border border-emerald-900/30 bg-emerald-500/[0.04] p-3 text-emerald-100/80">
              {probe.data.diagnosis}
            </div>
            {probe.data.row && (
              <pre className="overflow-auto rounded-lg border border-emerald-900/30 bg-black/60 p-3 text-[11px] text-emerald-100/70">
                {JSON.stringify(probe.data.row, null, 2)}
              </pre>
            )}
          </div>
        )}
        {probe.error && (
          <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-200">
            {(probe.error as Error).message}
          </p>
        )}
      </section>

      {/* Grants verification */}
      <section className="rounded-2xl border border-emerald-900/40 bg-black/40 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-emerald-50">Data API GRANTs</h2>
            <p className="mt-1 text-xs text-emerald-200/50">
              Required grants for tables the app relies on. If a row is red, the related feature
              will silently fail in the browser.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => grants.refetch()}
            disabled={grants.isFetching}
            className="border-emerald-900/40 bg-black/30 text-emerald-100"
          >
            <RefreshCw className={`mr-2 h-3.5 w-3.5 ${grants.isFetching ? "animate-spin" : ""}`} />
            Recheck
          </Button>
        </div>

        {grants.isLoading && <p className="mt-4 text-xs text-emerald-200/40">Checking…</p>}
        {grants.data && (
          <>
            <div className="mt-4">
              {grants.data.all_ok ? (
                <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" /> All required grants present
                </p>
              ) : (
                <p className="inline-flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs text-rose-200">
                  <AlertTriangle className="h-3.5 w-3.5" /> One or more tables missing required
                  grants
                </p>
              )}
            </div>

            <div className="mt-4 overflow-hidden rounded-lg border border-emerald-900/30">
              <table className="w-full text-sm">
                <thead className="bg-emerald-500/5 text-[11px] uppercase tracking-wider text-emerald-200/50">
                  <tr>
                    <th className="px-3 py-2 text-left">Table</th>
                    <th className="px-3 py-2 text-left">authenticated</th>
                    <th className="px-3 py-2 text-left">anon</th>
                    <th className="px-3 py-2 text-left">service_role</th>
                    <th className="px-3 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {grants.data.tables.map((t) => (
                    <tr key={t.table} className="border-t border-emerald-900/20 align-top">
                      <td className="px-3 py-2 font-mono text-emerald-100">{t.table}</td>
                      <td className="px-3 py-2 text-[12px]">
                        <GrantCell
                          required={t.required.authenticated}
                          granted={t.granted.authenticated}
                          missing={t.missing.authenticated}
                        />
                      </td>
                      <td className="px-3 py-2 text-[12px]">
                        <GrantCell
                          required={t.required.anon}
                          granted={t.granted.anon}
                          missing={t.missing.anon}
                        />
                      </td>
                      <td className="px-3 py-2 text-[12px]">
                        <GrantCell
                          required={t.required.service_role}
                          granted={t.granted.service_role}
                          missing={t.missing.service_role}
                        />
                      </td>
                      <td className="px-3 py-2">
                        {t.ok ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" /> OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-300">
                            <XCircle className="h-3.5 w-3.5" /> Fix
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {grants.error && (
          <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-200">
            {(grants.error as Error).message}
          </p>
        )}
      </section>
    </div>
  );
}

function Row({
  label,
  value,
  tone,
  mono,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "warn";
  mono?: boolean;
}) {
  const color =
    tone === "good"
      ? "text-emerald-300"
      : tone === "bad"
        ? "text-rose-300"
        : tone === "warn"
          ? "text-amber-300"
          : "text-emerald-100";
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-emerald-900/20 pb-2">
      <span className="text-xs uppercase tracking-wider text-emerald-200/40">{label}</span>
      <span className={`${color} ${mono ? "font-mono text-[12px]" : ""} text-right break-all`}>
        {value}
      </span>
    </div>
  );
}

function GrantCell({
  required,
  granted,
  missing,
}: {
  required: string[];
  granted: string[];
  missing?: string[];
}) {
  if (required.length === 0) {
    return <span className="text-emerald-200/30">— not required —</span>;
  }
  return (
    <div className="space-y-1">
      <div className="text-emerald-100/80">
        {granted.length ? granted.join(", ") : <span className="text-emerald-200/30">none</span>}
      </div>
      {missing && missing.length > 0 && (
        <div className="text-rose-300">missing: {missing.join(", ")}</div>
      )}
    </div>
  );
}
