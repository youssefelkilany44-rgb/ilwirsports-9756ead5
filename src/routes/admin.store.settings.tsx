import { previewStoreTaxPolicy } from "@/lib/store/tax-policy-preview.functions";
import { CURRENT_STORE_TAX_POLICY } from "@/lib/store/tax-policy";
import { createFileRoute } from "@tanstack/react-router";
import { getStaffRole } from "@/lib/admin.functions";
import { StoreSettingsOperations } from "@/components/admin/StoreSettingsOperations";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { getStoreWhatsappNumber, setStoreWhatsappNumber } from "@/lib/store-settings.functions";
import { getStoreEarlyAccessPromoStatus, setFeatureFlags } from "@/lib/feature-flags.functions";
import { getStoreTrustSettings, setStoreTrustSettings } from "@/lib/store-trust.functions";
import { PaymentCommandCenter } from "@/components/admin/payments/PaymentCommandCenter";

// PaymentMethodsPanel superseded by PaymentCommandCenter for unified commerce (Spec 028)
export const PaymentMethodsPanel = PaymentCommandCenter;
import { BADGE_TYPES, BADGE_FLAG_KEY, useBadgeSettings } from "@/lib/store-badge-settings";
import { BADGE_LABEL } from "@/lib/store-badges";
import { getStoreFeedPreview } from "@/lib/store-feed.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { Loader2 } from "lucide-react";

/** Format untrusted server/query errors without leaking bodies or credentials. */
function settingsError(value: unknown) {
  const e =
    value && typeof value === "object"
      ? (value as {
          message?: unknown;
          status?: unknown;
          response?: { status?: unknown };
          code?: unknown;
          name?: unknown;
        })
      : {};
  const message = typeof e.message === "string" ? e.message : "Could not complete operation";
  const code =
    typeof e.code === "string" ? e.code : typeof e.name === "string" ? e.name : "SERVER_FN_ERROR";
  const httpStatus = Number(e.status ?? e.response?.status ?? 500);
  return { message, code, httpStatus: Number.isSafeInteger(httpStatus) ? httpStatus : 500 };
}

export const Route = createFileRoute("/admin/store/settings")({
  component: StoreSettingsPage,
});

function StoreSettingsPage() {
  const getFn = useServerFn(getStoreWhatsappNumber);
  const staffFn = useServerFn(getStaffRole);
  const staffRoles = useQuery({
    queryKey: ["admin-store-settings-roles"],
    queryFn: () => staffFn(),
  });
  const setFn = useServerFn(setStoreWhatsappNumber);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["store-whatsapp"],
    queryFn: () => getFn(),
  });

  const [value, setValue] = useState("");
  useEffect(() => {
    if (data?.whatsapp_number != null) setValue(data.whatsapp_number);
  }, [data?.whatsapp_number]);

  const save = useMutation({
    mutationFn: () =>
      setFn({ data: { whatsapp_number: value.trim() === "" ? null : value.trim() } }),
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["store-whatsapp"] });
    },
    onError: (e: unknown) => toast.error(settingsError(e).message),
  });

  const canEditWhatsapp = !isLoading && !error && data !== undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:p-6">
      <h1 className="font-display text-2xl font-bold text-foreground">Store settings</h1>
      <p className="mt-1 text-sm text-foreground/60">
        Public contact details surfaced on checkout & orders.
      </p>

      <StoreTaxPolicyPanel />

      {isLoading ? (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          Loading WhatsApp settings…
        </div>
      ) : error ? (
        <div role="alert" className="mt-6 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5">
          <p className="font-semibold text-rose-200">Couldn&apos;t load WhatsApp settings</p>
          <p className="mt-1 text-xs text-rose-200/80">
            The current value is unknown, so saving is disabled to avoid overwriting it.
          </p>
          <Button className="mt-4" variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-border bg-card p-5">
          <Label htmlFor="wa">WhatsApp order number</Label>
          <Input
            id="wa"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="+60179242617"
            inputMode="tel"
            className="mt-2"
          />
          <p className="mt-2 text-xs text-foreground/50">
            E.164 format only (e.g. <code>+60179242617</code>). Leave blank to hide the WhatsApp
            button.
          </p>
          <Button
            className="mt-4"
            onClick={() => save.mutate()}
            disabled={save.isPending || !canEditWhatsapp}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      )}

      <StoreSettingsOperations
        roles={staffRoles.data?.roles ?? []}
        checkingRoles={staffRoles.isLoading}
      />
      <div className="mt-6" id="payment-command-center">
        <PaymentCommandCenter />
      </div>
      <StoreEarlyAccessPromoPanel />
      <TrustSettingsPanel />
      <BadgeSettingsPanel />
      <ChannelFeedsPanel />
    </div>
  );
}

/** Safe admin toggle using the existing audited feature-flag authority. */
function StoreEarlyAccessPromoPanel() {
  const read = useServerFn(getStoreEarlyAccessPromoStatus);
  const write = useServerFn(setFeatureFlags);
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["store-early-access-promo-admin"],
    queryFn: () => read(), staleTime: 0 });
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      write({ data: { flags: [{ key: "store_early_access_promo", enabled }] } }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["store-early-access-promo-admin"] }),
        qc.invalidateQueries({ queryKey: ["feature_flags"] }),
      ]);
      toast.success("Early-access promotion setting saved");
    },
    onError: (error: Error) => toast.error(error.message || "Could not update the setting"),
  });
  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-5" aria-labelledby="early-access-promo-label">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="early-access-promo-label" className="font-display text-base font-semibold text-foreground">Members · Early Access</h2>
          <p className="mt-1 max-w-lg text-xs text-muted-foreground">
            OFF hides promotional drop cards and membership early-access claims. Product publication dates
            and checkout restrictions are controlled separately.
          </p>
        </div>
        <Switch id="store-early-access-promo" checked={status.data?.enabled === true}
          onCheckedChange={(enabled) => save.mutate(enabled)}
          disabled={status.isLoading || status.isError || save.isPending}
          aria-label="Enable members early-access marketing" />
      </div>
      {status.isLoading && <p role="status" className="mt-2 text-xs text-muted-foreground">Loading saved setting…</p>}
      {status.isError && (
        <div role="alert" className="mt-3 text-xs text-rose-300">
          Setting unavailable; changes disabled.
          <Button type="button" variant="outline" className="ml-3 min-h-10" onClick={() => status.refetch()}>Retry</Button>
        </div>
      )}
      {!status.isLoading && !status.isError && (
        <p role="status" className="mt-3 text-xs font-medium text-foreground">
          {status.data?.enabled ? "ON · Promotional surfaces may appear" : "OFF · Promotional surfaces hidden"}
        </p>
      )}
    </section>
  );
}

function useFeedHead(url: string) {
  return useQuery({
    queryKey: ["feed-head", url],
    queryFn: async () => {
      const r = await fetch(url, { method: "HEAD", cache: "no-store" });
      return {
        status: r.status,
        etag: r.headers.get("etag"),
        lastModified: r.headers.get("last-modified"),
        date: r.headers.get("date"),
      };
    },
    staleTime: 30_000,
  });
}

function FeedRow({ label, url }: { label: string; url: string }) {
  const head = useFeedHead(url);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-emerald-900/20 bg-card px-3 py-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-foreground">{label}</div>
        <div className="mt-0.5 break-all text-[11px] text-foreground/60">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-muted-foreground"
          >
            {url}
          </a>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-foreground/50">
          {head.isLoading ? (
            <span>Checking headers…</span>
          ) : head.error ? (
            <span className="text-red-300">HEAD failed: {settingsError(head.error).message}</span>
          ) : head.data ? (
            <>
              <span>
                Last generated:{" "}
                <b className="text-foreground/80">
                  {head.data.lastModified ? new Date(head.data.lastModified).toLocaleString() : "—"}
                </b>
              </span>
              <span className="truncate">
                ETag: <code>{head.data.etag ?? "—"}</code>
              </span>
              <span>HTTP {head.data.status}</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            const ok = await copyTextWithFallback(url);
            if (ok) toast.success(`${label} URL copied`);
            else toast.error("Copy failed — select and copy manually");
          }}
        >
          Copy URL
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a href={url} target="_blank" rel="noopener noreferrer">
            Download feed
          </a>
        </Button>
        <Button size="sm" variant="ghost" disabled={head.isFetching} onClick={() => head.refetch()}>
          {head.isFetching ? "…" : "Refresh"}
        </Button>
      </div>
    </div>
  );
}

function ChannelFeedsPanel() {
  const PROD_ORIGIN = "https://ilwirsports.app";
  const currentOrigin = typeof window !== "undefined" ? window.location.origin : PROD_ORIGIN;
  const isProdHost = currentOrigin === PROD_ORIGIN;
  const feeds = [
    { label: "Google Merchant (XML)", path: "/api/public/store-feed/google.xml" },
    { label: "Meta / Facebook / Instagram (CSV)", path: "/api/public/store-feed/meta.csv" },
    { label: "TikTok Catalog (CSV)", path: "/api/public/store-feed/tiktok.csv" },
  ];
  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold text-foreground">Channel feeds</h2>
      <p className="mt-1 text-xs text-foreground/60">
        Submit the <b>Production</b> URLs below to Google Merchant, Meta Catalog and TikTok Catalog.
        Only active products with real images and stock are included.
      </p>

      <div className="mt-4">
        <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 ring-1 ring-emerald-400/30">
            Production · submit these
          </span>
          <span className="text-foreground/50">ilwirsports.app</span>
        </div>
        <div className="space-y-2">
          {feeds.map((f) => (
            <FeedRow key={`prod-${f.path}`} label={f.label} url={`${PROD_ORIGIN}${f.path}`} />
          ))}
        </div>
      </div>

      {!isProdHost && (
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-200/80">
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 ring-1 ring-amber-400/30">
              Preview host · QA only
            </span>
            <span className="text-amber-100/60 break-all">{currentOrigin}</span>
          </div>
          <p className="mb-2 text-[11px] text-amber-100/70">
            Do <b>not</b> submit these to Google / Meta / TikTok — the preview host can change or go
            offline.
          </p>
          <div className="space-y-2">
            {feeds.map((f) => (
              <FeedRow key={`prev-${f.path}`} label={f.label} url={`${currentOrigin}${f.path}`} />
            ))}
          </div>
        </div>
      )}

      <FeedPreview />
    </div>
  );
}

const SKIP_REASON_LABELS: Record<string, string> = {
  "missing slug/title": "Missing slug or title",
  "not yet published": "Unpublished / scheduled",
  "no image": "No image or video poster",
  "no variants": "Out of stock (no purchasable variants)",
};

function labelForReason(reason: string) {
  if (SKIP_REASON_LABELS[reason]) return SKIP_REASON_LABELS[reason];
  if (reason.startsWith("status=")) {
    const s = reason.slice("status=".length);
    if (s === "draft") return "Draft";
    if (s === "hidden" || s === "archived") return "Hidden / archived";
    return `Status: ${s}`;
  }
  return reason;
}

type SkippedRow = { id: string; slug: string | null; title: string | null; reason: string };

function csvEscape(v: string) {
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function downloadSkippedCsv(rows: SkippedRow[]) {
  const header = "id,slug,title,reason\n";
  const body = rows
    .map((r) =>
      [r.id, r.slug ?? "", r.title ?? "", labelForReason(r.reason)]
        .map((v) => csvEscape(String(v)))
        .join(","),
    )
    .join("\n");
  const blob = new Blob([header + body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `store-feed-skipped-${new Date().toISOString().slice(0, 19)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function FeedPreview() {
  const previewFn = useServerFn(getStoreFeedPreview);
  const qc = useQueryClient();
  const SERVER_ENDPOINT = "server fn: getStoreFeedPreview";
  const { data, isLoading, isFetching, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["store-feed-preview"],
    queryFn: () => previewFn({ data: { limit: 5 } }),
    staleTime: 60_000,
  });

  const [regenerating, setRegenerating] = useState(false);
  const [lastRun, setLastRun] = useState<{
    at: number;
    status: "ok" | "error";
    httpStatus: number;
    code?: string;
    message?: string;
  } | null>(null);
  const [skippedOpen, setSkippedOpen] = useState(false);
  const [skipQuery, setSkipQuery] = useState("");
  const [skipPage, setSkipPage] = useState(0);
  const SKIP_PAGE_SIZE = 25;

  const doRegenerate = async () => {
    setRegenerating(true);
    try {
      await qc.invalidateQueries({ queryKey: ["store-feed-preview"] });
      const res = await refetch();
      const err = res.error;
      if (err) {
        const { httpStatus, code, message } = settingsError(err);
        setLastRun({ at: Date.now(), status: "error", httpStatus, code, message });
        toast.error("Feed regenerate failed", {
          description: `${SERVER_ENDPOINT} — HTTP ${httpStatus} · ${code} · ${message}`,
          action: { label: "Retry", onClick: () => doRegenerate() },
        });
      } else {
        setLastRun({ at: Date.now(), status: "ok", httpStatus: 200 });
        // refresh per-feed HEAD headers (Last-Modified / ETag / HTTP status)
        await qc.invalidateQueries({ queryKey: ["feed-head"] });
        await qc.refetchQueries({ queryKey: ["feed-head"] });
        if (res.data) {
          toast.success(
            `Feed refreshed · ${res.data.included} included · ${res.data.skipped} skipped`,
          );
        }
      }
    } catch (e: unknown) {
      const { httpStatus, code, message } = settingsError(e);
      setLastRun({
        at: Date.now(),
        status: "error",
        httpStatus,
        code,
        message,
      });
      toast.error("Feed regenerate failed", {
        description: `${SERVER_ENDPOINT} — HTTP ${httpStatus} · ${message}`,
        action: { label: "Retry", onClick: () => doRegenerate() },
      });
    } finally {
      setRegenerating(false);
    }
  };

  const skippedAll: SkippedRow[] = data?.skippedAll ?? [];
  const skipBreakdown = (() => {
    const counts = new Map<string, number>();
    for (const s of skippedAll) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  })();

  const busy = isFetching || regenerating;

  return (
    <div className="mt-4 rounded-lg border border-emerald-900/20 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-foreground/70">
          Feed preview
          {dataUpdatedAt ? (
            <span className="ml-2 font-normal normal-case text-foreground/40">
              updated {new Date(dataUpdatedAt).toLocaleTimeString()}
            </span>
          ) : null}
          <div className="mt-0.5 font-normal normal-case text-[10px] text-foreground/40">
            Endpoint: <code>{SERVER_ENDPOINT}</code>
          </div>
        </div>
        <Button size="sm" variant="ghost" disabled={busy} onClick={doRegenerate}>
          {busy ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              Regenerating…
            </span>
          ) : (
            "Regenerate"
          )}
        </Button>
      </div>

      {lastRun && (
        <div
          className={`mt-2 rounded border px-2 py-1 text-[11px] ${
            lastRun.status === "ok"
              ? "border-border bg-emerald-900/10 text-foreground/80"
              : "border-red-900/40 bg-red-900/10 text-red-200"
          }`}
        >
          Last regenerate: HTTP <b>{lastRun.httpStatus}</b>
          {lastRun.code ? (
            <>
              {" "}
              · <code>{lastRun.code}</code>
            </>
          ) : null}
          {lastRun.message ? <> — {lastRun.message}</> : null}
          <span className="ml-2 text-foreground/40">
            {new Date(lastRun.at).toLocaleTimeString()}
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="mt-2 text-xs text-foreground/50">Loading…</div>
      ) : error ? (
        <div className="mt-2 text-xs text-red-300">
          {SERVER_ENDPOINT} — {settingsError(error).message ?? "Could not load preview"}
        </div>
      ) : data ? (
        <>
          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-foreground/70">
            <span>
              Included: <b className="text-foreground">{data.included}</b>
            </span>
            <span>
              Skipped: <b className="text-foreground">{data.skipped}</b>
            </span>
            <span className="truncate">
              ETag: <code>{data.etag}</code>
            </span>
            <span>Last-Modified: {data.lastModified}</span>
          </div>
          {data.sample.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[11px] text-foreground/80">
                <thead className="text-foreground/50">
                  <tr>
                    <th className="pr-2 text-left">Title</th>
                    <th className="pr-2 text-left">Price</th>
                    <th className="pr-2 text-left">Availability</th>
                    <th className="pr-2 text-left">Size/Color</th>
                    <th className="text-left">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sample.map((s) => (
                    <tr key={s.id} className="border-t border-emerald-900/20">
                      <td className="max-w-[220px] truncate pr-2 py-1">{s.title}</td>
                      <td className="pr-2 py-1">{s.price}</td>
                      <td className="pr-2 py-1">{s.availability}</td>
                      <td className="pr-2 py-1">
                        {[s.size, s.color].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="max-w-[240px] truncate py-1">
                        <a
                          href={s.link}
                          className="text-emerald-300 hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {s.link}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.skipped > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-foreground/60">
                Why products were skipped
              </div>
              {skipBreakdown.length > 0 && (
                <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-foreground/70">
                  {skipBreakdown.map(([reason, count]) => (
                    <li key={reason} className="rounded bg-emerald-900/20 px-2 py-0.5">
                      {labelForReason(reason)}: <b className="text-foreground">{count}</b>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setSkippedOpen((v) => !v)}>
                  {skippedOpen ? "Hide" : "Show"} skipped products ({skippedAll.length})
                </Button>
                {skippedAll.length > 0 && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const ok = await copyTextWithFallback(JSON.stringify(skippedAll, null, 2));
                        if (ok) toast.success("Skipped list copied as JSON");
                        else toast.error("Copy failed");
                      }}
                    >
                      Copy JSON
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => downloadSkippedCsv(skippedAll)}
                    >
                      Export CSV
                    </Button>
                  </>
                )}
              </div>
              {skippedOpen &&
                skippedAll.length > 0 &&
                (() => {
                  const q = skipQuery.trim().toLowerCase();
                  const filtered = q
                    ? skippedAll.filter(
                        (s) =>
                          (s.slug ?? "").toLowerCase().includes(q) ||
                          (s.title ?? "").toLowerCase().includes(q) ||
                          labelForReason(s.reason).toLowerCase().includes(q),
                      )
                    : skippedAll;
                  const pageCount = Math.max(1, Math.ceil(filtered.length / SKIP_PAGE_SIZE));
                  const page = Math.min(skipPage, pageCount - 1);
                  const pageRows = filtered.slice(
                    page * SKIP_PAGE_SIZE,
                    (page + 1) * SKIP_PAGE_SIZE,
                  );
                  return (
                    <div className="mt-2">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Input
                          value={skipQuery}
                          onChange={(e) => {
                            setSkipQuery(e.target.value);
                            setSkipPage(0);
                          }}
                          placeholder="Search slug, name, or reason…"
                          className="h-8 max-w-xs text-xs"
                        />
                        <span className="text-[11px] text-foreground/50">
                          {filtered.length} / {skippedAll.length} matching
                        </span>
                      </div>
                      <div className="max-h-72 overflow-auto rounded border border-emerald-900/20">
                        <table className="w-full text-[11px] text-foreground/80">
                          <thead className="sticky top-0 bg-card text-foreground/50">
                            <tr>
                              <th className="px-2 py-1 text-left">Slug</th>
                              <th className="px-2 py-1 text-left">Name</th>
                              <th className="px-2 py-1 text-left">Reason</th>
                              <th className="px-2 py-1 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((s) => (
                              <tr key={s.id} className="border-t border-emerald-900/20">
                                <td className="px-2 py-1 font-mono text-foreground/70">
                                  {s.slug ?? "—"}
                                </td>
                                <td className="px-2 py-1">{s.title ?? "—"}</td>
                                <td className="px-2 py-1">{labelForReason(s.reason)}</td>
                                <td className="px-2 py-1 text-right">
                                  <a
                                    href={`/admin/store/products?edit=${encodeURIComponent(s.id)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-emerald-300 hover:underline"
                                  >
                                    Edit →
                                  </a>
                                </td>
                              </tr>
                            ))}
                            {pageRows.length === 0 && (
                              <tr>
                                <td
                                  colSpan={4}
                                  className="px-2 py-3 text-center text-foreground/40"
                                >
                                  No skipped products match.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {pageCount > 1 && (
                        <div className="mt-2 flex items-center justify-between text-[11px] text-foreground/60">
                          <span>
                            Page {page + 1} of {pageCount}
                          </span>
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={page <= 0}
                              onClick={() => setSkipPage((p) => Math.max(0, p - 1))}
                            >
                              Prev
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={page >= pageCount - 1}
                              onClick={() => setSkipPage((p) => Math.min(pageCount - 1, p + 1))}
                            >
                              Next
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

function BadgeSettingsPanel() {
  const enabled = useBadgeSettings();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (type: (typeof BADGE_TYPES)[number], next: boolean) => {
    setBusy(type);
    try {
      const key = BADGE_FLAG_KEY(type);
      const { error } = await supabase.from("feature_flags").upsert(
        {
          key,
          enabled: next,
          status: "coming_soon",
          title: `Badge: ${BADGE_LABEL[type]}`,
          message: null,
        },
        { onConflict: "key" },
      );
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["badge-settings"] });
      toast.success(`${BADGE_LABEL[type]} badge ${next ? "enabled" : "hidden"}`);
    } catch (e: unknown) {
      toast.error(settingsError(e).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold text-foreground">Product badges</h2>
      <p className="mt-1 text-xs text-foreground/60">
        Toggle any badge off to hide it globally across the storefront and product pages. Changes
        apply within seconds via realtime.
      </p>
      <div className="mt-4 space-y-3">
        {BADGE_TYPES.map((b) => (
          <div
            key={b}
            className="flex items-center justify-between rounded-lg border border-emerald-900/20 bg-card px-3 py-2"
          >
            <div>
              <div className="text-sm font-semibold text-foreground">{BADGE_LABEL[b]}</div>
              <div className="text-[11px] text-foreground/50">
                Rule key: <code>{b}</code>
              </div>
            </div>
            <Switch
              checked={enabled[b] !== false}
              disabled={busy === b}
              onCheckedChange={(v) => toggle(b, !!v)}
              aria-label={`Toggle ${BADGE_LABEL[b]}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Spec 015 T082 / FR-E01 — delivery & returns truth editor. Writes the
 * `store_settings.delivery_window_text` / `returns_policy_text` locale maps
 * the PDP, cart and /shipping-returns read. Blank = unset = honest
 * fallback copy on the storefront.
 */
function TrustSettingsPanel() {
  const getFn = useServerFn(getStoreTrustSettings);
  const setFn = useServerFn(setStoreTrustSettings);
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["store-trust-settings"],
    queryFn: () => getFn(),
  });

  const [deliveryEn, setDeliveryEn] = useState("");
  const [deliveryMs, setDeliveryMs] = useState("");
  const [returnsEn, setReturnsEn] = useState("");
  const [returnsMs, setReturnsMs] = useState("");
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (seeded || !data) return;
    const d = (data.delivery_window_text ?? {}) as Record<string, string>;
    const r = (data.returns_policy_text ?? {}) as Record<string, string>;
    setDeliveryEn(d.en ?? "");
    setDeliveryMs(d.ms ?? "");
    setReturnsEn(r.en ?? "");
    setReturnsMs(r.ms ?? "");
    setSeeded(true);
  }, [data, seeded]);

  const save = useMutation({
    mutationFn: () =>
      setFn({
        data: {
          delivery_window_text: {
            ...(deliveryEn.trim() ? { en: deliveryEn.trim() } : {}),
            ...(deliveryMs.trim() ? { ms: deliveryMs.trim() } : {}),
          },
          returns_policy_text: {
            ...(returnsEn.trim() ? { en: returnsEn.trim() } : {}),
            ...(returnsMs.trim() ? { ms: returnsMs.trim() } : {}),
          },
        },
      }),
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["store-trust-settings"] });
    },
    onError: (e: unknown) => toast.error(settingsError(e).message),
  });

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold text-foreground">Delivery & returns truth</h2>
      <p className="mt-1 text-xs text-foreground/60">
        Shown on product pages, the cart and /shipping-returns. Leave a field blank and the
        storefront renders the honest fallback instead of guessing.
      </p>
      {isLoading ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading delivery & returns…</p>
      ) : error ? (
        <div role="alert" className="mt-4">
          <p className="text-sm text-rose-200">Couldn&apos;t load delivery & returns settings</p>
          <Button className="mt-2" variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <Label htmlFor="trust-delivery-en">Delivery window (English)</Label>
            <Input
              id="trust-delivery-en"
              value={deliveryEn}
              onChange={(e) => setDeliveryEn(e.target.value)}
              placeholder="Ships from Kuala Lumpur in 2–5 working days"
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="trust-delivery-ms">Delivery window (Malay, optional)</Label>
            <Input
              id="trust-delivery-ms"
              value={deliveryMs}
              onChange={(e) => setDeliveryMs(e.target.value)}
              placeholder="Dihantar dari Kuala Lumpur dalam 2–5 hari bekerja"
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="trust-returns-en">Returns policy (English)</Label>
            <Input
              id="trust-returns-en"
              value={returnsEn}
              onChange={(e) => setReturnsEn(e.target.value)}
              placeholder="Wrong or damaged item? Contact us within 14 days"
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="trust-returns-ms">Returns policy (Malay, optional)</Label>
            <Input
              id="trust-returns-ms"
              value={returnsMs}
              onChange={(e) => setReturnsMs(e.target.value)}
              placeholder="Item salah atau rosak? Hubungi kami dalam 14 hari"
              className="mt-2"
            />
          </div>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </div>
  );
}


function StoreTaxPolicyPanel() {
  const preview = useServerFn(previewStoreTaxPolicy);
  const [variant,setVariant]=useState("");
  const [country,setCountry]=useState("MY");
  const [quantity,setQuantity]=useState("1");
  const result=useMutation({mutationFn:()=>preview({data:{
    items:[{variant_id:variant.trim(),quantity:Number(quantity)}],shipping_country:country.trim(),
  }}),throwOnError:false});
  return <section className="mt-6 space-y-3 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-semibold">Tax policy and quote validation</h2>
    <p className="text-sm text-muted-foreground">Active policy: {CURRENT_STORE_TAX_POLICY.policy_id}. No separate tax charge is currently collected. This does not determine legal tax liability.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm">Variant ID<Input className="mt-1" value={variant} disabled={result.isPending} onChange={e=>{setVariant(e.target.value);result.reset();}} placeholder="Variant UUID" /></label>
      <label className="text-sm">Quantity<Input className="mt-1" type="number" min={1} max={100} value={quantity} disabled={result.isPending} onChange={e=>{setQuantity(e.target.value);result.reset();}} /></label>
      <label className="text-sm">Shipping country<Input className="mt-1" value={country} disabled={result.isPending} onChange={e=>{setCountry(e.target.value);result.reset();}} /></label>
    </div>
    <Button type="button" variant="outline" onClick={()=>result.mutate()} disabled={result.isPending||!variant.trim()||!country.trim()}>Preview guest quote</Button>
    {result.isPending&&<p role="status" className="text-sm">Validating quote...</p>}
    {result.isError&&<p role="alert" className="text-sm text-rose-300">{settingsError(result.error).message}</p>}
    {result.data&&<div role="status" className="space-y-1 text-sm">
      <p>Policy version {result.data.policy.version}; quote version {result.data.quote_version}.</p>
      <p>Tax: {result.data.currency} {(result.data.tax_cents/100).toFixed(2)}. Quote total: {result.data.currency} {(result.data.grand_total_cents/100).toFixed(2)}.</p>
      <p>No order or payment created. Guest eligibility only.</p>
    </div>}
  </section>;
}
