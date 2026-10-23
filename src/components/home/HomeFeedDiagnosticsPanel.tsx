import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { getHomeFeedDiagnostics, type HomeFeedDiagRow } from "@/lib/home-feed-diagnostics.functions";
import { Button } from "@/components/ui/button";
import { DiagnosticsCard, type DiagnosticCheck } from "@/components/staff/DiagnosticsCard";
import { useI18n } from "@/lib/i18n";

/** A carousel slower than this is reported as "Slow", not "Working". */
export const HOME_FEED_SLOW_MS = 800;

/** Plain-language names for the five carousel probes. */
const CAROUSEL_NAME_KEYS: Record<string, string> = {
  clubs: "staff.homeFeed.clubs",
  sessions: "staff.homeFeed.sessions",
  tournaments: "staff.homeFeed.tournaments",
  sponsors: "staff.homeFeed.sponsors",
  whatsapp_groups: "staff.homeFeed.whatsapp_groups",
};

/**
 * Admin-only diagnostics for the Home tab carousels, rendered as a DiagnosticsCard.
 *
 * Shown only when BOTH hold: the staff lens is ON for this browser (`enabled`), and
 * the server has confirmed the caller is an admin (`isAdmin`, from getMyStaffStatus).
 * The probe itself is admin-only on the server, so the query never runs otherwise.
 * `enabled` already requires staff status and the admin kill switch.
 */
export function HomeFeedDiagnosticsPanel() {
  const { t, locale } = useI18n();
  const { enabled, isAdmin } = useStaffLens();
  const isLive = enabled && isAdmin;
  const run = useServerFn(getHomeFeedDiagnostics);
  const q = useQuery({
    queryKey: ["home-feed-diagnostics"],
    queryFn: () => run(),
    enabled: isLive,
    // Short-lived cache: dedupe rapid re-renders and tab focus refetches
    // (repeated per-table probes are expensive) while still surfacing
    // regressions within a couple of minutes.
    staleTime: 120_000,
    gcTime: 300_000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: false,
  });

  if (!isLive) return null;

  const rows = q.data?.rows ?? [];
  const checks = rows.map((r) => toCheck(r, t));
  const updatedAt = q.dataUpdatedAt
    ? new Date(q.dataUpdatedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    : undefined;

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 min-w-11"
          onClick={() => q.refetch()}
          disabled={q.isFetching}
          aria-label={t("home.diagnostics.refresh")}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
        </Button>
      </div>
      {q.isLoading ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
          {t("home.diagnostics.running")}
        </p>
      ) : q.error ? (
        <p role="alert" className="rounded-2xl border border-destructive/40 bg-card p-4 text-xs text-destructive">
          {(q.error as Error).message}
        </p>
      ) : (
        <DiagnosticsCard
          title={t("home.diagnostics.title")}
          summary={t("staff.homeFeed.summary")}
          checks={checks}
          updatedAt={updatedAt}
        />
      )}
    </div>
  );
}

function toCheck(r: HomeFeedDiagRow, t: (key: string, values?: Record<string, string | number>) => string): DiagnosticCheck {
  const seconds = (r.latencyMs / 1000).toFixed(2);
  const latency = t("staff.homeFeed.latency", { seconds });
  const name = CAROUSEL_NAME_KEYS[r.table] ? t(CAROUSEL_NAME_KEYS[r.table]) : r.table;
  const threshold = t("staff.homeFeed.under", { seconds: (HOME_FEED_SLOW_MS / 1000).toFixed(1) });

  if (!r.ok) {
    return {
      name,
      status: "fail",
      value: latency,
      threshold,
      whatItMeans: t("staff.homeFeed.failMeans"),
      whatToDo: t("staff.homeFeed.failTodo"),
      errorText: [r.table, r.code, r.message].filter(Boolean).join(" "),
    };
  }
  const rowsText = t("staff.homeFeed.rows", { count: r.count });
  if (r.latencyMs > HOME_FEED_SLOW_MS) {
    return {
      name,
      status: "warn",
      value: `${rowsText} · ${latency}`,
      threshold,
      whatItMeans: t("staff.homeFeed.slowMeans"),
      whatToDo: t("staff.homeFeed.slowTodo"),
    };
  }
  return { name, status: "ok", value: `${rowsText} · ${latency}`, threshold };
}
