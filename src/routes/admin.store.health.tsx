import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Activity, Check, X, RefreshCw, CircleDashed } from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { getStoreHealth, type StoreHealthCheck } from "@/lib/store-admin.functions";

export const Route = createFileRoute("/admin/store/health")({
  head: () => ({ meta: [{ title: "Health · Store · ILWIR" }] }),
  beforeLoad: ({ location }) => requireAdminSession("admin.store.health", location.pathname),
  component: HealthPage,
});

function StateMark({ state }: { state: StoreHealthCheck["state"] }) {
  if (state === "pass")
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald-300">
        <Check className="h-4 w-4" aria-hidden /> Pass
      </span>
    );
  if (state === "fail")
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-red-200">
        <X className="h-4 w-4" aria-hidden /> Needs a human
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
      <CircleDashed className="h-4 w-4" aria-hidden /> Unknown
    </span>
  );
}

function HealthPage() {
  const fetchHealth = useServerFn(getStoreHealth);
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["admin", "store", "health"],
    queryFn: () => fetchHealth(),
    staleTime: 60_000,
  });
  const checks = (data?.checks ?? []) as StoreHealthCheck[];

  return (
    <div className="mx-auto w-full max-w-3xl p-6 md:p-10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <Activity className="h-6 w-6 text-emerald-300" aria-hidden />
            <h1 className="font-display text-3xl font-bold text-foreground">Health</h1>
          </div>
          <p className="mt-1 max-w-[62ch] text-[13px] text-muted-foreground">
            The whole shop&apos;s pulse in one read. A check that cannot reach its source says{" "}
            <em>unknown</em> — never healthy, never silent. HitPay is shown as mode and presence
            only; no credential value ever leaves the server.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[11.5px] font-semibold text-muted-foreground transition hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
          Re-check
        </button>
      </div>

      <div className="mt-5" data-testid="store-health">
        <StoreAdminSurfaceState
          surfaceId="admin-store-health"
          surfaceName="Store health"
          isLoading={isLoading}
          error={error}
          isEmpty={!data}
          emptyTitle="Health is unavailable"
          emptyMessage="The checks could not run. That is not the same as a healthy shop."
          onRetry={() => refetch()}
        >
          {data && (
            <>
              <p
                className="rounded-2xl border border-border bg-card/60 p-4 text-[13px] leading-relaxed text-foreground"
                data-testid="store-health-summary"
              >
                {data.summary}{" "}
                <span className="text-muted-foreground">
                  Checked {new Date(dataUpdatedAt || data.checkedAt).toLocaleString()} · Kuala
                  Lumpur.
                </span>
              </p>
              <ul className="mt-3 space-y-2">
                {checks.map((check) => (
                  <li
                    key={check.key}
                    className={`rounded-2xl border p-4 ${
                      check.state === "fail"
                        ? "border-red-400/40 bg-red-500/[0.06]"
                        : check.state === "pass"
                          ? "border-border bg-card/60"
                          : "border-dashed border-border bg-card/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-sm font-semibold text-foreground">{check.name}</h2>
                      <StateMark state={check.state} />
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-foreground/80">
                      {check.actual}
                    </p>
                    {check.state !== "pass" && (
                      <p className="mt-1 text-[12px] text-muted-foreground">
                        Good looks like: {check.expected}
                      </p>
                    )}
                    <Link
                      to={check.link as any}
                      className="mt-2 inline-flex min-h-[44px] items-center text-[13px] font-medium text-emerald-300 underline-offset-2 hover:underline"
                    >
                      Open related surface
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </StoreAdminSurfaceState>
      </div>
    </div>
  );
}
