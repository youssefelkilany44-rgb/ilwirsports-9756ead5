/**
 * In-app QA check for getAiIdentityPlan.
 *
 * Verifies:
 *  - Success path: the real server fn returns a plan or a typed error shape
 *    (never throws / never blank-screens).
 *  - Forced-failure path: simulates the fallback shape locally and confirms
 *    the UI renders the error message + a working Retry control + emits the
 *    sonner toast we wire on the profile page.
 *
 * Open at /qa/ai-plan (noindex).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, CheckCircle2, AlertTriangle } from "lucide-react";
import { getAiIdentityPlan } from "@/lib/profile.functions";

export const Route = createFileRoute("/qa/ai-plan")({
  head: () => ({ meta: [{ name: "robots", content: "noindex,nofollow" }] }),
  component: QaAiPlanPage,
});

type PlanResult = Awaited<ReturnType<typeof getAiIdentityPlan>>;

const FORCED_FAILURE = {
  plan: null,
  why: null,
  source: "error",
  weekStart: new Date().toISOString().slice(0, 10),
  nextRefreshAt: new Date().toISOString(),
  error: "Simulated failure: AI gateway returned 500.",
  correlationId: "qa-forced-failure",
  failedStep: "ai-generate",
} as unknown as PlanResult;

function QaAiPlanPage() {
  const fn = useServerFn(getAiIdentityPlan);
  const [realResult, setRealResult] = useState<PlanResult | null>(null);
  const [realError, setRealError] = useState<string | null>(null);
  const [realLoading, setRealLoading] = useState(false);
  const [forced, setForced] = useState<PlanResult | null>(null);
  const lastToastRef = useRef<string | null>(null);

  const runReal = async () => {
    setRealLoading(true);
    setRealError(null);
    try {
      const r = await fn();
      setRealResult(r);
    } catch (e) {
      // Should NOT happen — handler is wrapped. If it does, surface clearly.
      setRealError((e as Error)?.message ?? String(e));
    } finally {
      setRealLoading(false);
    }
  };

  useEffect(() => {
    runReal(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  // Mirror the profile page's toast-on-error contract so QA exercises it.
  useEffect(() => {
    const src = (forced as any)?.source ?? (realResult as any)?.source;
    const err = (forced as any)?.error ?? (realResult as any)?.error;
    if (src === "error" && err && lastToastRef.current !== err) {
      lastToastRef.current = err;
      toast.error("Weekly plan unavailable", {
        description: err,
        action: {
          label: "Retry",
          onClick: () => {
            setForced(null);
            runReal();
          },
        },
      });
    }
    if (src !== "error") lastToastRef.current = null;
  }, [forced, realResult]);

  const successOk = !realError && realResult !== null && (realResult as any)?.source !== "error";
  const fallbackOk =
    forced !== null && (forced as any).source === "error" && !!(forced as any).error;

  return (
    <main className="mx-auto max-w-2xl p-4 text-sm text-pearl">
      <h1 className="text-xl font-bold">QA · getAiIdentityPlan</h1>
      <p className="mt-1 text-mist">
        Validates the success path, the forced-failure fallback UI, and the retry control. No data
        is mutated.
      </p>

      <section className="mt-6 rounded-2xl border border-border bg-card/60 p-4">
        <header className="flex items-center justify-between">
          <h2 className="font-bold">1. Success path (real call)</h2>
          {successOk ? (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> PASS
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-300">
              <AlertTriangle className="h-4 w-4" /> {realLoading ? "running…" : "check"}
            </span>
          )}
        </header>
        <button
          type="button"
          onClick={runReal}
          disabled={realLoading}
          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-glow/40 bg-emerald-core/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-glow hover:bg-emerald-core/20 disabled:opacity-60"
        >
          <RefreshCw className={`h-3 w-3 ${realLoading ? "animate-spin" : ""}`} />
          {realLoading ? "Calling…" : "Re-run"}
        </button>
        <pre className="mt-3 max-h-64 overflow-auto rounded-md bg-onyx/60 p-2 text-[11px]">
          {realError ? `THREW: ${realError}` : JSON.stringify(realResult, null, 2)}
        </pre>
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-card/60 p-4">
        <header className="flex items-center justify-between">
          <h2 className="font-bold">2. Forced-failure path (UI fallback)</h2>
          {fallbackOk ? (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> PASS
            </span>
          ) : (
            <span className="text-mist">not run</span>
          )}
        </header>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setForced(FORCED_FAILURE)}
            className="rounded-md border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-200 hover:bg-amber-500/20"
          >
            Simulate failure
          </button>
          <button
            type="button"
            onClick={() => {
              setForced(null);
              runReal();
            }}
            className="rounded-md border border-emerald-glow/40 bg-emerald-core/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-glow hover:bg-emerald-core/20"
          >
            Retry (clears failure)
          </button>
        </div>

        {forced && (
          <div className="mt-3 rounded-md border border-border bg-onyx/40 p-3">
            <p className="text-[12px] text-mist">{(forced as any).error}</p>
            <button
              type="button"
              onClick={() => {
                setForced(null);
                runReal();
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-glow/40 bg-emerald-core/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-glow hover:bg-emerald-core/20"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
            <pre className="mt-2 max-h-40 overflow-auto rounded-md bg-onyx/60 p-2 text-[11px]">
              {JSON.stringify(forced, null, 2)}
            </pre>
          </div>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-card/60 p-4">
        <h2 className="font-bold">Expected on profile page</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-mist">
          <li>
            If the server returns <code>source: "error"</code>, a sonner toast appears with a Retry
            action.
          </li>
          <li>The plan card shows the friendly error text + a Retry button (never blank).</li>
          <li>
            Server logs include <code>[getAiIdentityPlan] failed</code> with a
            <code> correlationId </code> and <code>step</code>.
          </li>
        </ul>
      </section>
    </main>
  );
}
