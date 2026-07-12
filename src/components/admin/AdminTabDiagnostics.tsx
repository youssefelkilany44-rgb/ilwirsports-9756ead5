/**
 * AdminTabDiagnostics — small inspector for any admin tab.
 *
 * Shows last fetch time, applied filters and whether the route
 * returned data, so an empty tab can be diagnosed at a glance.
 * Collapsed by default to stay out of the way.
 */
import { useEffect, useState } from "react";
import { getLastNavBlock, subscribeNavBlock } from "@/components/admin/AdminNavButton";

export interface AdminTabDiagnosticsProps {
  tabName: string;
  /** Currently applied filters / params (e.g. { status: "draft", from: "2026-01-01" }) */
  filters?: Record<string, unknown>;
  /** Timestamp the last successful fetch resolved at (Date | ISO string | null). */
  lastFetchedAt?: Date | string | null;
  /** Whether the most recent fetch returned any rows / payload. */
  hasData: boolean;
  /** Count surfaced to the user (post-filter). */
  visibleCount?: number;
  /** Underlying total before client-side filtering. */
  totalCount?: number;
  /** True while a fetch is in-flight. */
  isFetching?: boolean;
  /** Optional error from the most recent fetch. */
  error?: unknown;
  /** Re-trigger the loader / query. */
  onReload?: () => void;
  /** Exact request params used to compute the result (URL query, body, etc.). */
  requestParams?: Record<string, unknown>;
  /** Short summary of the response payload (top-level keys + counts). */
  responseSummary?: Record<string, unknown> | string | null;
}

function fmt(ts: Date | string | null | undefined): string {
  if (!ts) return "never";
  const d = typeof ts === "string" ? new Date(ts) : ts;
  if (Number.isNaN(d.getTime())) return "never";
  return d.toLocaleString();
}

export function AdminTabDiagnostics(props: AdminTabDiagnosticsProps) {
  const {
    tabName,
    filters,
    lastFetchedAt,
    hasData,
    visibleCount,
    totalCount,
    isFetching,
    error,
    onReload,
    requestParams,
    responseSummary,
  } = props;
  const [open, setOpen] = useState(false);

  const activeFilters = Object.entries(filters ?? {}).filter(
    ([, v]) => v !== undefined && v !== null && v !== "" && v !== "all",
  );

  const dotColor = error
    ? "bg-rose-400"
    : isFetching
      ? "bg-amber-400 animate-pulse"
      : hasData
        ? "bg-emerald-400"
        : "bg-slate-400";

  const [navBlock, setNavBlock] = useState(getLastNavBlock());
  useEffect(() => subscribeNavBlock(setNavBlock), []);
  const recentBlock = navBlock && Date.now() - navBlock.at < 60_000 ? navBlock : null;

  return (
    <div className="mt-3 rounded-lg border border-border/60 bg-card/30 text-xs">
      {recentBlock && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
          <span>
            ⚠ Last navigation blocked → <code className="text-amber-100">{recentBlock.to}</code>{" "}
            <span className="opacity-80">({recentBlock.reason})</span>
          </span>
          <a
            href={`/admin/login?redirect=${encodeURIComponent(recentBlock.from)}`}
            className="rounded border border-amber-400/40 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/20"
          >
            Sign in
          </a>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-muted-foreground hover:text-foreground"
      >
        <span className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
          <span className="font-medium">Diagnostics · {tabName}</span>
          <span className="opacity-70">
            {isFetching
              ? "fetching…"
              : error
                ? "error"
                : hasData
                  ? `returned data${typeof visibleCount === "number" ? ` (${visibleCount}${typeof totalCount === "number" && totalCount !== visibleCount ? `/${totalCount}` : ""})` : ""}`
                  : "empty payload"}
          </span>
        </span>
        <span className="opacity-60">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-border/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
          <Row k="Last fetch" v={fmt(lastFetchedAt)} />
          <Row k="In flight" v={isFetching ? "yes" : "no"} />
          <Row k="Returned data" v={hasData ? "yes" : "no"} />
          {typeof totalCount === "number" && <Row k="Total rows" v={String(totalCount)} />}
          {typeof visibleCount === "number" && <Row k="After filters" v={String(visibleCount)} />}
          <div>
            <span className="text-foreground">Filters:</span>{" "}
            {activeFilters.length === 0 ? (
              <span className="opacity-70">none</span>
            ) : (
              <span className="opacity-90">
                {activeFilters.map(([k, v]) => `${k}=${String(v)}`).join(", ")}
              </span>
            )}
          </div>
          {requestParams && Object.keys(requestParams).length > 0 && (
            <details className="rounded border border-border/40 bg-background/40 p-2">
              <summary className="cursor-pointer text-foreground">Request params</summary>
              <pre className="mt-1 overflow-x-auto text-[10.5px] opacity-90">
                {JSON.stringify(requestParams, null, 2)}
              </pre>
            </details>
          )}
          {responseSummary != null && (
            <details className="rounded border border-border/40 bg-background/40 p-2">
              <summary className="cursor-pointer text-foreground">Response payload summary</summary>
              <pre className="mt-1 overflow-x-auto text-[10.5px] opacity-90">
                {typeof responseSummary === "string"
                  ? responseSummary
                  : JSON.stringify(responseSummary, null, 2)}
              </pre>
            </details>
          )}
          {error ? (
            <div className="text-rose-300">
              Error: {error instanceof Error ? error.message : String(error)}
            </div>
          ) : null}
          {onReload && (
            <button
              type="button"
              onClick={onReload}
              disabled={isFetching}
              className="mt-1 rounded border border-border bg-background/40 px-2 py-1 text-[11px] font-medium text-foreground hover:border-primary disabled:opacity-50"
            >
              {isFetching ? "Reloading…" : "Reload tab data"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <span className="text-foreground">{k}:</span> <span className="opacity-90">{v}</span>
    </div>
  );
}

export interface OnboardingStep {
  title: string;
  body: string;
}

export interface AdminTabOnboardingProps {
  title: string;
  description: string;
  steps: OnboardingStep[];
  actions?: { label: string; onClick?: () => void; href?: string; primary?: boolean }[];
}

/**
 * Onboarding / empty-state card shown when an admin SEO tab has no
 * data and the user needs guidance on what to do next.
 */
export function AdminTabOnboarding({
  title,
  description,
  steps,
  actions,
}: AdminTabOnboardingProps) {
  return (
    <div className="mt-6 rounded-2xl border border-border bg-card/40 p-6">
      <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p>
      <ol className="mt-4 space-y-2 text-sm text-muted-foreground">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-primary/40 text-[11px] font-semibold text-primary">
              {i + 1}
            </span>
            <span>
              <span className="font-medium text-foreground">{s.title}.</span> {s.body}
            </span>
          </li>
        ))}
      </ol>
      {actions && actions.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {actions.map((a) =>
            a.href ? (
              <a
                key={a.label}
                href={a.href}
                className={
                  a.primary
                    ? "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
                    : "rounded-md border border-border px-4 py-2 text-sm text-foreground hover:border-primary"
                }
              >
                {a.label}
              </a>
            ) : (
              <button
                key={a.label}
                type="button"
                onClick={a.onClick}
                className={
                  a.primary
                    ? "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
                    : "rounded-md border border-border px-4 py-2 text-sm text-foreground hover:border-primary"
                }
              >
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/**
 * useTourGate — controls whether an onboarding tour is shown.
 *
 * Auto-shows when the tab has zero/few items (`itemCount <= threshold`).
 * Returns a `forceShown` override and a `restart()` action so an admin
 * can replay the tour for testing even when the tab is full.
 */
export function useTourGate(itemCount: number, threshold = 3) {
  const [forced, setForced] = useState(false);
  const autoShow = itemCount <= threshold;
  return {
    shown: autoShow || forced,
    auto: autoShow,
    restart: () => setForced(true),
    dismiss: () => setForced(false),
  };
}

export function RestartTourButton({ onRestart }: { onRestart: () => void }) {
  return (
    <button
      type="button"
      onClick={onRestart}
      className="rounded-full border border-border/60 bg-card/40 px-3 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary hover:text-foreground"
    >
      Replay onboarding tour
    </button>
  );
}
