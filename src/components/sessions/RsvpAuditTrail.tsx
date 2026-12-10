import { csvSpreadsheetCell } from "@/lib/csv-safe";
/**
 * RsvpAuditTrail — host/organizer-only collapsible log of RSVP state
 * changes (and host-setting tweaks) for a session, sourced from the existing
 * session_change_log table.
 *
 * Adds: date-range + field/status filters and a CSV export so hosts can
 * review or share the trail quickly. No new analytics/tables.
 */
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ChevronDown, Download, History, Loader2 } from "lucide-react";
import { getRsvpAuditTrail, type RsvpAuditEntry } from "@/lib/session-attendance.functions";
import { useI18n } from "@/lib/i18n";

type TFn = (key: string, params?: Record<string, string | number>) => string;

function relTime(iso: string, t: TFn): string {
  const ts = new Date(iso).getTime();
  const dt = Date.now() - ts;
  if (dt < 60_000) return t("sd.rat.rel.justNow");
  if (dt < 3600_000) return t("sd.rat.rel.m", { n: Math.round(dt / 60_000) });
  if (dt < 86_400_000) return t("sd.rat.rel.h", { n: Math.round(dt / 3600_000) });
  return t("sd.rat.rel.d", { n: Math.round(dt / 86_400_000) });
}

function chipFor(field: string, value: string | null, t: TFn): string {
  if (field !== "rsvp") return value ?? "—";
  if (!value) return t("sd.rat.chip.pending");
  if (value === "en_route") return t("sd.rat.chip.enRoute");
  if (value === "confirmed") return t("sd.rat.chip.confirmed");
  if (value === "in") return t("sd.rat.chip.in");
  if (value === "late") return t("sd.rat.chip.late");
  if (value === "out") return t("sd.rat.chip.out");
  return value;
}

type FieldFilter = "all" | "rsvp" | "settings";
type StatusFilter = "all" | "in" | "late" | "out" | "pending" | "en_route";
type RangeFilter = "all" | "24h" | "7d" | "30d";

const RANGE_MS: Record<RangeFilter, number | null> = {
  all: null,
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

function csvEscape(v: string): string {
  return csvSpreadsheetCell(v);
}

function classifyEvent(r: RsvpAuditEntry): {
  event_type: "rsvp" | "reconfirm" | "settings";
  actor_type: "user" | "system";
} {
  if (r.field !== "rsvp") return { event_type: "settings", actor_type: "user" };
  if (r.new_value === "en_route")
    return { event_type: "reconfirm", actor_type: r.actor_id ? "user" : "system" };
  return { event_type: "rsvp", actor_type: r.actor_id ? "user" : "system" };
}

function toCsv(rows: RsvpAuditEntry[]): string {
  const header = [
    "timestamp_iso",
    "timestamp_local",
    "event_type",
    "actor_id",
    "actor_name",
    "actor_type",
    "field",
    "previous_value",
    "new_value",
    "reconfirmed_at_iso",
    "summary",
  ];
  const body = rows.map((r) => {
    const local = (() => {
      try {
        return new Date(r.created_at).toLocaleString();
      } catch {
        return r.created_at;
      }
    })();
    const { event_type, actor_type } = classifyEvent(r);
    const reconfirmedAt = event_type === "reconfirm" ? r.created_at : "";
    return [
      r.created_at,
      local,
      event_type,
      r.actor_id,
      r.actor_name ?? "",
      actor_type,
      r.field,
      r.prev_value ?? "",
      r.new_value ?? "",
      reconfirmedAt,
      r.summary ?? "",
    ]
      .map((c) => csvEscape(String(c)))
      .join(",");
  });
  return [header.join(","), ...body].join("\n");
}

export function RsvpAuditTrail({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  const fetcher = useServerFn(getRsvpAuditTrail);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<RsvpAuditEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fieldFilter, setFieldFilter] = useState<FieldFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [range, setRange] = useState<RangeFilter>("all");

  useEffect(() => {
    if (!open || rows !== null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetcher({ data: { session_id: sessionId } })
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(e?.message ?? t("sd.rat.loadError")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Only stable values may be deps. `loading` re-ran the effect and the
    // cleanup discarded the in-flight response; `fetcher` (useServerFn) is
    // a NEW function every render and did the same. Live repro 2026-12-07:
    // server answered 200 in ~600ms, panel stayed on "Loading history…".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows, sessionId]);

  const filtered = useMemo(() => {
    if (!rows) return [] as RsvpAuditEntry[];
    const cutoff = RANGE_MS[range];
    const since = cutoff ? Date.now() - cutoff : null;
    return rows.filter((r) => {
      if (since && new Date(r.created_at).getTime() < since) return false;
      if (fieldFilter === "rsvp" && r.field !== "rsvp") return false;
      if (fieldFilter === "settings" && r.field === "rsvp") return false;
      if (statusFilter !== "all") {
        if (r.field !== "rsvp") return false;
        const v = r.new_value ?? "pending";
        if (v !== statusFilter) return false;
      }
      return true;
    });
  }, [rows, range, fieldFilter, statusFilter]);

  function onExport() {
    if (filtered.length === 0) return;
    try {
      const csv = toCsv(filtered);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const filename = `rsvp-audit-${sessionId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t("sd.rat.toast.done"), {
        description: t(
          filtered.length === 1 ? "sd.rat.toast.doneDesc.one" : "sd.rat.toast.doneDesc.other",
          { count: filtered.length, filename },
        ),
      });
    } catch (err: any) {
      toast.error(t("sd.rat.toast.fail"), { description: err?.message ?? t("sd.rat.toast.failDesc") });
    }
  }

  const selectCls =
    "rounded-lg border border-border bg-background px-2 py-1 text-[11px] text-pearl focus:border-emerald-glow focus:outline-none";

  return (
    <section aria-label={t("sd.rat.title")} className="rounded-3xl border border-border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="rsvp-audit-body"
        className="flex w-full items-center justify-between gap-3 rounded-3xl px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
      >
        <span className="flex items-center gap-2">
          <History className="h-4 w-4 text-mist" aria-hidden />
          <span className="font-display text-sm font-bold text-pearl">{t("sd.rat.title")}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-mist transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>

      {open && (
        <div id="rsvp-audit-body" className="border-t border-border px-4 py-3">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist">
              {t("sd.rat.range")}
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as RangeFilter)}
                className={selectCls}
                aria-label={t("sd.rat.rangeAria")}
              >
                <option value="all">{t("sd.rat.range.all")}</option>
                <option value="24h">{t("sd.rat.range.24h")}</option>
                <option value="7d">{t("sd.rat.range.7d")}</option>
                <option value="30d">{t("sd.rat.range.30d")}</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist">
              {t("sd.rat.type")}
              <select
                value={fieldFilter}
                onChange={(e) => setFieldFilter(e.target.value as FieldFilter)}
                className={selectCls}
                aria-label={t("sd.rat.typeAria")}
              >
                <option value="all">{t("sd.rat.type.all")}</option>
                <option value="rsvp">{t("sd.rat.type.rsvp")}</option>
                <option value="settings">{t("sd.rat.type.settings")}</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist">
              {t("sd.rat.status")}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className={selectCls}
                aria-label={t("sd.rat.statusAria")}
                disabled={fieldFilter === "settings"}
              >
                <option value="all">{t("sd.rat.status.all")}</option>
                <option value="in">{t("sd.rat.status.in")}</option>
                <option value="late">{t("sd.rat.status.late")}</option>
                <option value="en_route">{t("sd.rat.status.enRoute")}</option>
                <option value="out">{t("sd.rat.status.out")}</option>
                <option value="pending">{t("sd.rat.status.pending")}</option>
              </select>
            </label>
            <button
              type="button"
              onClick={onExport}
              disabled={filtered.length === 0}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow disabled:opacity-50"
              aria-label={t("sd.rat.exportAria")}
            >
              <Download className="h-3.5 w-3.5" aria-hidden /> {t("sd.rat.export")}
            </button>
          </div>

          {loading && (
            <div className="flex items-center gap-2 py-4 text-xs text-mist">
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]"
                aria-hidden
              />
              {t("sd.rat.loading")}
            </div>
          )}
          {error && (
            <p role="alert" className="py-3 text-xs text-coral">
              {error}
            </p>
          )}
          {!loading && !error && rows && filtered.length === 0 && (
            <p className="py-3 text-xs text-mist">
              {rows.length === 0 ? t("sd.rat.emptyNone") : t("sd.rat.emptyFilter")}
            </p>
          )}
          {!loading && !error && filtered.length > 0 && (
            <ol className="divide-y divide-border">
              {filtered.map((r) => (
                <li key={r.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                  {r.actor_avatar ? (
                    <img
                      src={r.actor_avatar}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div aria-hidden className="h-7 w-7 shrink-0 rounded-full bg-border" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-pearl">
                      {r.actor_name ?? t("sd.rat.player")}
                    </p>
                    <p className="text-[11px] text-mist">
                      {r.field === "rsvp" ? (
                        <>
                          <span className="rounded bg-background px-1.5 py-0.5 text-[10px] text-mist">
                            {chipFor(r.field, r.prev_value, t)}
                          </span>{" "}
                          <span aria-hidden>→</span>{" "}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              r.new_value === "en_route"
                                ? "bg-emerald-glow/20 text-emerald-glow"
                                : "bg-emerald-core/15 text-emerald-glow"
                            }`}
                          >
                            {chipFor(r.field, r.new_value, t)}
                          </span>
                        </>
                      ) : (
                        r.summary
                      )}
                    </p>
                  </div>
                  <time dateTime={r.created_at} className="shrink-0 text-[10px] text-mist">
                    {relTime(r.created_at, t)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
