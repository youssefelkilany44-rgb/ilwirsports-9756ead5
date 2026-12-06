import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, CircleHelp, ExternalLink, RefreshCw, Settings2, XCircle } from "lucide-react";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { MetaCatalogReadinessCard } from "@/components/admin/MetaCatalogReadinessCard";
import { getAdminConnectorStatuses } from "@/lib/admin-connectors.functions";
import { summarizeConnectorEvidence, type ConnectorEvidence, type ConnectorState } from "@/lib/admin-connector-status";
import { translate } from "@/lib/i18n";

const LOVABLE_CONNECTOR_GUIDE = "https://docs.lovable.dev/integrations/introduction";

export const Route = createFileRoute("/admin/connectors")({
  head: () => ({
    meta: [
      { title: "Connectors · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ConnectorsPage,
});

const CONNECTORS = [
  {
    id: "gsc",
    nameKey: "admin.connectors.name.gsc",
    detailKey: "admin.connectors.detail.gsc",
    manageHref: "/admin/seo-insights",
    manageLabelKey: "admin.connectors.manage.seo",
  },
  {
    id: "ga4",
    nameKey: "admin.connectors.name.ga4",
    detailKey: "admin.connectors.detail.ga4",
    manageHref: "/admin/analytics",
    manageLabelKey: "admin.connectors.manage.analytics",
  },
  {
    id: "metaPixel",
    nameKey: "admin.connectors.name.metaPixel",
    detailKey: "admin.connectors.detail.metaPixel",
    manageHref: "/admin/analytics",
    manageLabelKey: "admin.connectors.manage.analytics",
  },
  {
    id: "tiktokPixel",
    nameKey: "admin.connectors.name.tiktokPixel",
    detailKey: "admin.connectors.detail.tiktokPixel",
    manageHref: "/admin/store/settings",
    manageLabelKey: "admin.connectors.manage.storeFeeds",
  },
  {
    id: "googleMerchant",
    nameKey: "admin.connectors.name.googleMerchant",
    detailKey: "admin.connectors.detail.googleMerchant",
    manageHref: "/admin/store/settings",
    manageLabelKey: "admin.connectors.manage.storeFeeds",
  },
  {
    id: "metaFeed",
    nameKey: "admin.connectors.name.metaFeed",
    detailKey: "admin.connectors.detail.metaFeed",
    manageHref: "/admin/store/settings",
    manageLabelKey: "admin.connectors.manage.storeFeeds",
  },
  {
    id: "tiktokFeed",
    nameKey: "admin.connectors.name.tiktokFeed",
    detailKey: "admin.connectors.detail.tiktokFeed",
    manageHref: "/admin/store/settings",
    manageLabelKey: "admin.connectors.manage.storeFeeds",
  },
  {
    id: "hitpay",
    nameKey: "admin.connectors.name.hitpay",
    manageHref: "/admin/payments",
    manageLabelKey: "admin.connectors.manage.payments",
  },
  {
    id: "email",
    nameKey: "admin.connectors.name.email",
    detailKey: "admin.connectors.detail.email",
    manageHref: "/admin/email-health",
    manageLabelKey: "admin.connectors.manage.emailHealth",
  },
  {
    id: "resend",
    nameKey: "admin.connectors.name.resend",
    detailKey: "admin.connectors.detail.resend",
    manageHref: "/admin/email-domains",
    manageLabelKey: "admin.connectors.manage.emailDomains",
  },
  {
    id: "fcm",
    nameKey: "admin.connectors.name.fcm",
    detailKey: "admin.connectors.detail.fcm",
    manageHref: "/admin/push-diagnostics",
    manageLabelKey: "admin.connectors.manage.pushDiagnostics",
  },
  {
    id: "lovable",
    nameKey: "admin.connectors.name.lovable",
    detailKey: "admin.connectors.detail.lovable",
    manageHref: null,
    manageLabelKey: null,
  },
] as const;

const STATE_LABEL_KEY: Record<ConnectorState, string> = {
  connected: "admin.connectors.state.connected",
  attention: "admin.connectors.state.attention",
  configured: "admin.connectors.state.configured",
  not_configured: "admin.connectors.state.notConfigured",
  unknown: "admin.connectors.state.unknown",
};

const STATE_CLASS: Record<ConnectorState, string> = {
  connected: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
  attention: "border-rose-400/30 bg-rose-500/10 text-rose-200",
  configured: "border-amber-400/30 bg-amber-500/10 text-amber-100",
  not_configured: "border-border bg-muted/40 text-muted-foreground",
  unknown: "border-border bg-muted/40 text-muted-foreground",
};

function stateIcon(state: ConnectorState) {
  if (state === "connected") return <CheckCircle2 aria-hidden="true" className="h-4 w-4" />;
  if (state === "attention") return <AlertTriangle aria-hidden="true" className="h-4 w-4" />;
  if (state === "configured") return <Settings2 aria-hidden="true" className="h-4 w-4" />;
  if (state === "not_configured") return <XCircle aria-hidden="true" className="h-4 w-4" />;
  return <CircleHelp aria-hidden="true" className="h-4 w-4" />;
}

function formatDate(value: string | null, locale: string, t: (key: string) => string) {
  if (!value) return t("admin.connectors.time.notRecorded");
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return t("admin.connectors.time.recorded");
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function ConnectorsPage() {
  // Admin is English-only. The visitor's app language must not leak in here.
  const locale = "en-GB";
  const t = (key: string, values?: Record<string, string | number>) => translate("en", key, values);
  const fetchStatuses = useServerFn(getAdminConnectorStatuses);
  const query = useQuery({
    queryKey: ["admin-connector-statuses"],
    queryFn: () => fetchStatuses(),
    staleTime: 30_000,
  });

  const isDenied =
    query.isError &&
    query.error instanceof Error &&
    /admin access required|forbidden/i.test(query.error.message);

  const metaPixelConfigured = Boolean(import.meta.env.VITE_META_PIXEL_ID?.trim());
  const evidence: Record<string, ConnectorEvidence> | null = query.data
    ? {
        ...query.data.evidence,
        metaPixel: {
          ...query.data.evidence.metaPixel,
          configured: metaPixelConfigured,
        },
      }
    : null;

  const rows =
    evidence === null
      ? []
      : CONNECTORS.map((connector) => ({
          ...connector,
          summary: summarizeConnectorEvidence(evidence[connector.id]),
        }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 text-foreground sm:p-6">
      <AdminSurfaceGuide routePattern="/admin/connectors" />
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">{t("admin.connectors.title")}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t("admin.connectors.intro")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-emerald-400/40 hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw aria-hidden="true" className={"h-4 w-4 " + (query.isFetching ? "animate-spin" : "")} />
          {query.isFetching ? t("admin.connectors.refreshing") : t("admin.connectors.refresh")}
        </button>
      </header>

      {query.isLoading && (
        <div role="status" aria-live="polite" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          {t("admin.connectors.loading")}
        </div>
      )}

      {query.isError && (
        <section role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-5">
          <h2 className="font-semibold text-rose-100">
            {isDenied ? t("admin.connectors.deniedTitle") : t("admin.connectors.errorTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-rose-100/80">
            {isDenied
              ? t("admin.connectors.deniedBody")
              : t("admin.connectors.errorBody")}
          </p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-300/30 px-4 py-2 text-sm font-medium text-rose-100 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            {t("admin.connectors.retry")}
          </button>
        </section>
      )}

      {query.data && rows.length === 0 && (
        <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {t("admin.connectors.empty")}
        </section>
      )}

      {query.data && rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>{t("admin.connectors.unknownStateIntro")}</p>
            <p>{t("admin.connectors.observed", { time: formatDate(query.data.observedAt, locale, t) })}</p>
          </div>

          <section aria-labelledby="provider-status-heading" className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 sm:px-5">
              <h2 id="provider-status-heading" className="font-semibold text-foreground">{t("admin.connectors.providerStatus")}</h2>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((row) => {
                const { summary } = row;
                const lastError = !summary.historyAvailable
                  ? t("admin.connectors.lastError.historyUnavailable")
                  : !summary.tracksFailures
                    ? t("admin.connectors.lastError.untracked")
                    : summary.lastErrorAt
                      ? formatDate(summary.lastErrorAt, locale, t)
                      : t("admin.connectors.lastError.none");

                const note =
                  row.id === "googleMerchant" || row.id === "metaFeed" || row.id === "tiktokFeed"
                    ? t(query.data.feedPromotionEnabled ? "admin.connectors.note.feedEnabled" : "admin.connectors.note.feedDisabled")
                    : row.id === "hitpay"
                      ? t("admin.connectors.note.hitpay", {
                          mode: query.data.hitpayMode,
                          configuration: t(query.data.hitpayReady ? "admin.connectors.note.hitpayReady" : "admin.connectors.note.hitpayIncomplete"),
                        })
                      : row.id === "gsc" && query.data.evidence.gsc.configured === null
                        ? t("admin.connectors.note.gscPartial")
                      : row.id === "fcm" && query.data.fcmConfigurationIssue
                        ? t("admin.connectors.note.fcmConfigurationIssue")
                      : row.id === "fcm" && !query.data.fcmWebConfigPresent
                        ? t("admin.connectors.note.fcmWebConfigurationIncomplete")
                        : t(row.detailKey);

                return (
                  <li key={row.id} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-5 sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="font-semibold text-foreground">{t(row.nameKey)}</h3>
                        <span className={"inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium " + STATE_CLASS[summary.state]}>
                          {stateIcon(summary.state)}
                          {t(STATE_LABEL_KEY[summary.state])}
                        </span>
                      </div>
                      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{note}</p>
                      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                        <div className="flex flex-wrap gap-x-2">
                          <dt className="text-muted-foreground">{t("admin.connectors.lastSuccess")}</dt>
                          <dd className="font-medium text-foreground">
                            {formatDate(summary.lastSuccessAt, locale, t)}
                          </dd>
                        </div>
                        <div className="flex flex-wrap gap-x-2">
                          <dt className="text-muted-foreground">{t("admin.connectors.lastError")}</dt>
                          <dd className="font-medium text-foreground">
                            {lastError === t("admin.connectors.lastError.none") && row.id === "gsc"
                              ? t("admin.connectors.lastError.gsc")
                              : lastError}
                          </dd>
                        </div>
                      </dl>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:justify-end">
                      {row.manageHref && (
                        <a href={row.manageHref} className="tap-44 inline-flex items-center gap-1 text-emerald-300 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
                          {row.manageLabelKey ? t(row.manageLabelKey) : null}
                        </a>
                      )}
                      <a
                        href={LOVABLE_CONNECTOR_GUIDE}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tap-44 inline-flex items-center gap-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      >
                        {t("admin.connectors.howToConnect")} <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <MetaCatalogReadinessCard pixelConfigured={metaPixelConfigured} />

          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("admin.connectors.footer")}
          </p>
        </>
      )}
    </div>
  );
}
