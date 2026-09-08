import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Check, X, RefreshCw, Eye } from "lucide-react";
import { checkPublicCatalogueHealth } from "@/lib/store-admin.functions";
import type { CatalogueHealth } from "@/lib/store-health.server";

/**
 * "Can a stranger see the shop?" — asked out loud, on the page.
 *
 * The storefront was empty for every guest for weeks and nothing in the product
 * said so, because RLS filters silently and an empty shop returns HTTP 200.
 * This runs the one check that would have caught it, on demand, and shows the
 * answer in the same words an operator would use.
 */
export function PublicCatalogueHealthCard() {
  const probe = useServerFn(checkPublicCatalogueHealth);
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin", "store", "public-catalogue-health"],
    queryFn: () => probe(),
    staleTime: 5 * 60_000,
  });
  const health = data as CatalogueHealth | undefined;

  return (
    <section className="px-6 pb-2 pt-6 md:px-10" data-testid="public-catalogue-health">
      <div
        className={`rounded-2xl border p-4 ${
          !health
            ? "border-border bg-card/60"
            : health.ok
              ? "border-emerald-400/30 bg-emerald-500/[0.05]"
              : "border-red-400/40 bg-red-500/[0.06]"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <Eye
              className={`mt-0.5 h-4 w-4 ${health?.ok ? "text-emerald-300" : "text-muted-foreground"}`}
              aria-hidden
            />
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-muted-foreground">
                What a logged-out visitor sees
              </h3>
              <p
                className={`mt-1 max-w-[62ch] text-[12.5px] leading-relaxed ${
                  health?.ok ? "text-foreground" : "text-red-100"
                }`}
                data-testid="public-catalogue-health-summary"
              >
                {isLoading
                  ? "Asking the database the way a stranger does…"
                  : error
                    ? "The check could not run. That is not the same as a healthy shop."
                    : (health?.summary ?? "")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[11.5px] font-semibold text-muted-foreground transition hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
            Re-check
          </button>
        </div>

        {health && health.checks.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {health.checks.map((check) => (
              <li key={check.name} className="flex items-start gap-2 text-[12px]">
                {check.pass ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
                ) : (
                  <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300" aria-hidden />
                )}
                <span className="text-muted-foreground">
                  <span className={check.pass ? "text-foreground" : "text-red-100"}>
                    {check.name}
                  </span>{" "}
                  — {check.actual}
                  {!check.pass && (
                    <span className="text-muted-foreground"> · expected {check.expected}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
