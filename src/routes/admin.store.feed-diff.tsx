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
import { useMemo, useState } from "react";
import { getFeedDiff } from "@/lib/store-feed-diff.functions";
import { feedTitleMatchesStorefront } from "@/lib/store-feed-storefront";
import { Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/admin/store/feed-diff")({
  component: FeedDiffPage,
});

type FilterMode = "all" | "mismatches" | "errors";
type FieldFilter = "all" | "title" | "price" | "availability" | "image";

const ERROR_KEYWORDS = ["> 150", "Missing image", "differs", "unavailable", "unverified"];

function FeedDiffPage() {
  const load = useServerFn(getFeedDiff);
  const [mode, setMode] = useState<FilterMode>("all");
  const [field, setField] = useState<FieldFilter>("all");
  const [groupByChannel, setGroupByChannel] = useState(false);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-store-feed-diff"],
    queryFn: () => load(),
  });

  const rowMatchesField = (r: any) => {
    if (field === "all") return true;
    if (field === "image") return r.warnings.some((w: string) => /image/i.test(w));
    return r.warnings.some((w: string) => w.toLowerCase().includes(field));
  };
  const filteredRows = useMemo(() => {
    const rows = data?.rows ?? [];
    return rows.filter((r) => {
      if (mode === "mismatches" && r.warnings.length === 0) return false;
      if (
        mode === "errors" &&
        !r.warnings.some((w: string) => ERROR_KEYWORDS.some((k) => w.includes(k)))
      )
        return false;
      if (!rowMatchesField(r)) return false;
      return true;
    });
  }, [data, mode, field]);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-pearl">Feed vs Storefront</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Side-by-side preview of generated rows for Google Merchant, Meta Catalog, and
            TikTok Catalog — with mismatches vs the current public storefront highlighted. This is not a channel ingestion receipt; excluded products are listed separately.
          </p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {isLoading && (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-muted-foreground/80">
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
          No products are currently included in the ad feeds. Publish and activate at least one
          product to see feed rows here.
        </div>
      )}

      {data && data.rows.length > 0 && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-2 text-[11px]">
            <span className="text-emerald-300/70">Show:</span>
            {(["all", "mismatches", "errors"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full px-2.5 py-1 ring-1 ${mode === m ? "bg-emerald-500/25 text-foreground ring-emerald-400/40" : "bg-card text-muted-foreground ring-emerald-900/40 hover:bg-emerald-500/10"}`}
              >
                {m === "all" ? "All rows" : m === "mismatches" ? "Mismatches only" : "Errors only"}
              </button>
            ))}
            <span className="ml-3 text-emerald-300/70">Field:</span>
            {(["all", "title", "price", "availability", "image"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setField(f)}
                className={`rounded-full px-2.5 py-1 ring-1 ${field === f ? "bg-emerald-500/25 text-foreground ring-emerald-400/40" : "bg-card text-muted-foreground ring-emerald-900/40 hover:bg-emerald-500/10"}`}
              >
                {f === "all" ? "Any" : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
            <label className="ml-3 inline-flex items-center gap-1.5 text-muted-foreground/80">
              <input
                type="checkbox"
                checked={groupByChannel}
                onChange={(e) => setGroupByChannel(e.target.checked)}
                className="accent-emerald-400"
              />
              Group by channel
            </label>
            <span className="ml-auto text-emerald-300/60">
              {filteredRows.length} / {data.rows.length} shown
            </span>
          </div>

          {filteredRows.length === 0 && (
            <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
              Nothing matches these filters. Try switching back to <b>All rows</b>.
            </div>
          )}

          {groupByChannel && filteredRows.length > 0 ? (
            <div className="space-y-4">
              {(["google", "meta", "tiktok"] as const).map((channel) => {
                const label =
                  channel === "google"
                    ? "Google Merchant"
                    : channel === "meta"
                      ? "Meta Catalog"
                      : "TikTok Catalog";
                const rowsForChannel = filteredRows.filter((r) =>
                  r.warnings.length === 0 ? mode === "all" : true,
                );
                return (
                  <section key={channel}>
                    <h2 className="mb-2 font-display text-sm text-foreground">
                      {label} · {rowsForChannel.length} row(s)
                    </h2>
                    <div className="space-y-3">
                      {rowsForChannel.map((r) => (
                        <RowCard key={r.id + channel} r={r} onlyChannel={channel} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRows.map((r) => (
                <RowCard key={r.id} r={r} />
              ))}
            </div>
          )}
        </>
      )}

      {data && data.skipped.length > 0 && (
        <details className="mt-4 rounded-2xl border border-border bg-card p-3">
          <summary className="cursor-pointer text-xs text-muted-foreground/80">
            {data.skipped.length} product(s) skipped from feeds — click to audit reasons
          </summary>
          <ul className="mt-2 space-y-1 text-[11px] text-muted-foreground">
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
    <div className="rounded-xl bg-card p-2 ring-1 ring-emerald-900/40">
      <div className="mb-1 text-[10px] uppercase tracking-widest text-emerald-300/70">{label}</div>
      <div className="space-y-0.5 text-foreground/90">{children}</div>
    </div>
  );
}

function Field({
  label,
  value,
  mismatch,
}: {
  label: string;
  value: React.ReactNode;
  mismatch?: boolean;
}) {
  return (
    <div
      className={
        mismatch ? "rounded bg-rose-500/15 px-1 text-rose-100 ring-1 ring-rose-400/40" : ""
      }
    >
      <span className="text-emerald-300/60">{label}:</span>{" "}
      <span className={mismatch ? "font-medium" : ""}>{String(value ?? "—")}</span>
      {mismatch && <span className="ml-1 text-[10px] text-rose-200">≠ storefront</span>}
    </div>
  );
}

function RowCard({ r, onlyChannel }: { r: any; onlyChannel?: "google" | "meta" | "tiktok" }) {
  const channels = onlyChannel ? [onlyChannel] : (["google", "meta", "tiktok"] as const);
  return (
    <div
      className={`rounded-2xl border p-3 ${
        r.warnings.length
          ? "border-amber-500/40 bg-amber-500/5"
          : "border-border bg-card"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate font-display text-sm text-pearl">
          {r.storefront?.title ?? r.google.title}
        </span>
        {r.warnings.length ? (
          <span className="inline-flex items-center gap-1 text-[11px] text-amber-200">
            <AlertTriangle className="h-3 w-3" />
            {r.warnings.length} mismatch{r.warnings.length === 1 ? "" : "es"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> Matches storefront
          </span>
        )}
      </div>
      <div
        className={`grid grid-cols-1 gap-2 text-xs ${onlyChannel ? "sm:grid-cols-2" : "sm:grid-cols-4"}`}
      >
        <Col label="Storefront (live)">
          {r.storefront ? (
            <>
              <Field label="Title" value={r.storefront.title} />
              <Field label="Price" value={r.storefront.price??"Unverified"} />
              <Field label="Sellable stock" value={r.storefront.stock??"Unverified"} />
            </>
          ) : (
            <div className="text-amber-200">Public product or exact variant unavailable</div>
          )}
        </Col>
        {channels.map((k) => (
          <Col
            key={k}
            label={
              k === "google" ? "Google Merchant" : k === "meta" ? "Meta Catalog" : "TikTok Catalog"
            }
          >
            <Field
              label="Title"
              value={r[k].title}
              mismatch={!!r.storefront && !feedTitleMatchesStorefront(r[k].title, r.storefront.title)}
            />
            <Field
              label="Price"
              value={r[k].price}
              mismatch={!!r.storefront && String(r[k].price) !== String(r.storefront.price)}
            />
            <Field label="Availability" value={r[k].availability} />
            {r[k].availabilityDate&&<Field label="Shipping date" value={r[k].availabilityDate}/>}
          </Col>
        ))}
      </div>
      {r.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-amber-100">
          {r.warnings.map((w: string, i: number) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
