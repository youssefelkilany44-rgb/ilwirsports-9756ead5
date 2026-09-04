/**
 * Admin-only reputation parity verifier.
 *
 * Compares the canonical reputation compute for a userId via both the
 * self-view path and the public-view path (respecting the privacy toggle).
 * Highlights any axis or OVR mismatches so divergence between
 * `getAthleteStats` and `getPublicReputation` is caught immediately.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Search, ShieldCheck } from "lucide-react";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  verifyReputationParity,
  type ReputationVerifyResult,
} from "@/lib/admin/reputation-verify.functions";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/reputation-verify")({
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.reputation-verify", location.pathname);
  },
  head: () => ({
    meta: [
      { title: "Reputation Verifier · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ReputationVerifierPage,
});

function ReputationVerifierPage() {
  const verifyFn = useServerFn(verifyReputationParity);
  const [userId, setUserId] = useState("");
  const m = useMutation({
    mutationFn: (id: string) => verifyFn({ data: { userId: id } }),
    onError: (e: any) => {
      toast.error(e?.message ?? "Reputation verification failed");
    },
  });

  const result: ReputationVerifyResult | undefined = m.data;

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 text-pearl">
      <header className="mb-6 flex items-center gap-3">
        <ShieldCheck className="h-6 w-6 text-emerald-glow" />
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-emerald-glow">
            Admin · Diagnostics
          </p>
          <h1 className="font-display text-2xl font-bold">Reputation parity verifier</h1>
          <p className="mt-1 text-sm text-mist">
            Compare self vs public reputation for a userId and surface any mismatches in the
            canonical axes or OVR.
          </p>
        </div>
      </header>

      <AdminSurfaceGuide routePattern="/admin/reputation-verify" />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (userId.trim()) m.mutate(userId.trim());
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="user uuid (e.g. 11111111-2222-3333-4444-555555555555)"
            className="w-full rounded-xl border border-border bg-card/40 py-2.5 pl-9 pr-3 font-mono text-[12px] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!userId.trim() || m.isPending}
          className="rounded-xl border border-emerald-glow/50 bg-emerald-core/20 px-4 py-2 font-display text-[12px] font-bold uppercase tracking-[0.18em] text-emerald-glow disabled:opacity-50"
        >
          {m.isPending ? "Verifying…" : "Verify"}
        </button>
      </form>

      {m.error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-pearl"
        >
          {(m.error as Error).message}
        </div>
      )}

      {m.isPending && <VerifierSkeleton />}

      {!m.isPending && result && (
        <section className="mt-6 space-y-4" aria-live="polite">
          {!result.targetExists && (
            <div
              role="status"
              className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm"
            >
              No profile found for this userId.
            </div>
          )}

          {result.targetExists && (
            <>
              <div
                className={cn(
                  "flex items-center gap-3 rounded-2xl border p-4",
                  result.ok
                    ? "border-emerald-core/40 bg-emerald-core/10"
                    : "border-rose-500/40 bg-rose-500/10",
                )}
              >
                {result.ok ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-glow" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-rose-400" />
                )}
                <div className="text-sm">
                  <p className="font-display font-bold">
                    {result.ok
                      ? "Parity OK — self and public match."
                      : `${result.mismatches.length} mismatch${result.mismatches.length === 1 ? "" : "es"} detected.`}
                  </p>
                  {result.publicHidden && (
                    <p className="text-mist">
                      Public reputation is hidden by this user (privacy toggle off). Only the self
                      view is computed.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <SideCard title="Self view" ovr={result.self?.ovr} tier={result.self?.tier} />
                <SideCard
                  title={result.publicHidden ? "Public view (hidden)" : "Public view"}
                  ovr={result.public?.ovr}
                  tier={result.public?.tier}
                />
              </div>

              <div className="overflow-hidden rounded-2xl border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-card/40 font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
                    <tr>
                      <th className="px-3 py-2">Axis</th>
                      <th className="px-3 py-2">Self</th>
                      <th className="px-3 py-2">Public</th>
                      <th className="px-3 py-2">Match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.diff.map((d) => (
                      <tr
                        key={d.key}
                        className={cn("border-t border-border", !d.equal && "bg-rose-500/10")}
                      >
                        <td className="px-3 py-2 font-mono text-pearl">{d.key}</td>
                        <td className="px-3 py-2 font-mono">{d.selfValue ?? "—"}</td>
                        <td className="px-3 py-2 font-mono">{d.publicValue ?? "—"}</td>
                        <td className="px-3 py-2">
                          {d.equal ? (
                            <span className="text-emerald-glow">✓</span>
                          ) : (
                            <span className="text-rose-400">✗</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {result.mismatches.length > 0 && (
                <pre className="overflow-x-auto rounded-xl border border-rose-500/30 bg-onyx/80 p-3 text-[11px] text-pearl">
                  {JSON.stringify(result.mismatches, null, 2)}
                </pre>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function SideCard({ title, ovr, tier }: { title: string; ovr?: number; tier?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card/40 p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist">{title}</p>
      <p className="mt-1 font-display text-4xl font-black text-gold">{ovr ?? "—"}</p>
      <p className="text-[11px] text-mist">{tier ?? "—"}</p>
    </div>
  );
}

function VerifierSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      aria-label="Verifying reputation parity"
      className="mt-6 space-y-4"
    >
      <div className="h-14 rounded-2xl border border-border bg-card/40" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-24 rounded-2xl border border-border bg-card/40" />
        <div className="h-24 rounded-2xl border border-border bg-card/40" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-border">
        <div className="h-8 bg-card/40" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-9 border-t border-border bg-card/20" />
        ))}
      </div>
    </div>
  );
}
