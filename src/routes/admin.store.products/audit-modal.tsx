import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { auditProductSeo } from "@/lib/admin.functions";

/** One-click SEO audit modal — invokes the server-side auditor and lists
 *  every specific issue to fix (SEO title/desc, keywords, FAQ, pillars, image). */
export function AuditModal({
  productId,
  productTitle,
  onClose,
}: {
  productId: string;
  productTitle: string;
  onClose: () => void;
}) {
  const auditFn = useServerFn(auditProductSeo);
  const { data, isLoading, error } = useQuery({
    queryKey: ["seo-audit", productId],
    queryFn: () => auditFn({ data: { id: productId } }),
  });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-card p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[95dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-border bg-card p-4 sm:p-6"
      >
        <h3 className="font-display text-lg font-bold text-foreground">
          SEO audit — {productTitle}
        </h3>
        {isLoading && <p className="mt-3 text-xs text-muted-foreground">Auditing…</p>}
        {error && (
          <p className="mt-3 text-xs text-rose-300">{(error as any)?.message ?? "Audit failed"}</p>
        )}
        {data && (
          <>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {data.counts.errors} error{data.counts.errors === 1 ? "" : "s"} ·{" "}
              {data.counts.warnings} warning{data.counts.warnings === 1 ? "" : "s"}
            </p>
            {data.issues.length === 0 ? (
              <p className="mt-3 rounded-xl bg-emerald-500/10 p-3 text-sm text-foreground">
                ✓ All checks passed — this product is SEO-ready.
              </p>
            ) : (
              <ul className="mt-3 max-h-[60vh] space-y-2 overflow-auto">
                {data.issues.map((iss, i) => (
                  <li
                    key={i}
                    className={`rounded-lg border p-2 text-xs ${iss.severity === "error" ? "border-rose-500/40 bg-rose-500/5 text-rose-100" : "border-amber-500/40 bg-amber-500/5 text-amber-100"}`}
                  >
                    <span className="font-mono text-[10px] uppercase opacity-70">
                      {iss.severity} · {iss.field}
                    </span>
                    <p className="mt-0.5">{iss.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="mt-4 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-full bg-emerald-500/20 px-4 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

