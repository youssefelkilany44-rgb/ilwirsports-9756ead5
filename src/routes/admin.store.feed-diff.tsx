/**
 * Admin — Feed vs Storefront diff.
 *
 * Renders the exact rows that ship in the Google / Meta / TikTok product
 * feeds side by side with the live storefront values, and highlights any
 * mismatch (title truncation, price format, availability drift, missing
 * images). Read-only: does not touch checkout/publishing.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getFeedDiff } from "@/lib/store-feed-diff.functions";
import { Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/admin/store/feed-diff")({
  component: FeedDiffPage,
});

function FeedDiffPage() {
  const load = useServerFn(getFeedDiff);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-store-feed-diff"],
    queryFn: () => load(),
  });

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-pearl">Feed vs Storefront</h1>
          <p className="mt-1 text-sm text-emerald-200/70">
            Side-by-side view of every product row shipping to Google Merchant,
            Meta Catalog, and TikTok Shop — with mismatches vs the live
            storefront highlighted.
          </p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {isLoading && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-6 text-emerald-200/80">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the live feed rows…
        </div>
      )}

      {isError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
          Couldn't load the feed right now. {(error as any)?.message ?? ""}
          <button
            onClick={() => refetch()}
            className="ml-3 rounded-full bg-rose-500/20 px-3 py-1 text-xs"
          >
            Try again
          </button>
        </div>
      )}

      {data && data.rows.length === 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          No products are currently included in the ad feeds. Publish and
          activate at least one product to see feed rows here.
        </div>
      )}

      {data && data.rows.length > 0 && (
        <div className="space-y-3">
          {data.rows.map((r) => (
            <div
              key={r.id}
              className={`rounded-2xl border p-3 ${
                r.warnings.length
                  ? "border-amber-500/40 bg-amber-500/5"
                  : "border-emerald-900/40 bg-black/30"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="truncate font-display text-sm text-pearl">
                  {r.storefront?.title ?? r.google.title}
                </span>
                {r.warnings.length ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-200">
                    <AlertTriangle className="h-3 w-3" />
                    {r.warnings.length} mismatch
                    {r.warnings.length === 1 ? "" : "es"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Matches storefront
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-4">
                <Col label="Storefront (live)">
                  {r.storefront ? (
                    <>
                      <Field label="Title" value={r.storefront.title} />
                      <Field label="Price" value={r.storefront.price} />
                      <Field label="Stock" value={r.storefront.stock} />
                    </>
                  ) : (
                    <div className="text-amber-200">Product no longer live</div>
                  )}
                </Col>
                {(["google", "meta", "tiktok"] as const).map((k) => (
                  <Col key={k} label={k === "google" ? "Google Merchant" : k === "meta" ? "Meta Catalog" : "TikTok Shop"}>
                    <Field label="Title" value={r[k].title} mismatch={!!r.storefront && r[k].title !== r.storefront.title} />
                    <Field label="Price" value={r[k].price} mismatch={!!r.storefront && String(r[k].price) !== String(r.storefront.price)} />
                    <Field label="Availability" value={r[k].availability} />
                  </Col>
                ))}
              </div>
              {r.warnings.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-amber-100">
                  {r.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {data && data.skipped.length > 0 && (
        <details className="mt-4 rounded-2xl border border-emerald-900/40 bg-black/30 p-3">
          <summary className="cursor-pointer text-xs text-emerald-200/80">
            {data.skipped.length} product(s) skipped from feeds — click to
            audit reasons
          </summary>
          <ul className="mt-2 space-y-1 text-[11px] text-emerald-200/70">
            {data.skipped.map((s) => (
              <li key={s.id}>
                <b>{s.title ?? s.slug ?? s.id}</b> — {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Col({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-black/40 p-2 ring-1 ring-emerald-900/40">
      <div className="mb-1 text-[10px] uppercase tracking-widest text-emerald-300/70">
        {label}
      </div>
      <div className="space-y-0.5 text-emerald-50/90">{children}</div>
    </div>
  );
}

function Field({ label, value, mismatch }: { label: string; value: React.ReactNode; mismatch?: boolean }) {
  return (
    <div className={mismatch ? "rounded bg-rose-500/15 px-1 text-rose-100 ring-1 ring-rose-400/40" : ""}>
      <span className="text-emerald-300/60">{label}:</span>{" "}
      <span className={mismatch ? "font-medium" : ""}>{String(value ?? "—")}</span>
      {mismatch && <span className="ml-1 text-[10px] text-rose-200">≠ storefront</span>}
    </div>
  );
}
