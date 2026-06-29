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
import {
  getRsvpAuditTrail,
  type RsvpAuditEntry,
} from "@/lib/session-attendance.functions";

function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  const dt = Date.now() - t;
  if (dt < 60_000) return "just now";
  if (dt < 3600_000) return `${Math.round(dt / 60_000)}m ago`;
  if (dt < 86_400_000) return `${Math.round(dt / 3600_000)}h ago`;
  return `${Math.round(dt / 86_400_000)}d ago`;
}

function chipFor(field: string, value: string | null): string {
  if (field !== "rsvp") return value ?? "—";
  if (!value) return "pending";
  if (value === "en_route") return "on the way";
  if (value === "confirmed") return "confirmed";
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
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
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
  const fetcher = useServerFn(getRsvpAuditTrail);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<RsvpAuditEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fieldFilter, setFieldFilter] = useState<FieldFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [range, setRange] = useState<RangeFilter>("all");

  useEffect(() => {
    if (!open || rows !== null || loading) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetcher({ data: { session_id: sessionId } })
      .then((r) => !cancelled && setRows(r))
      .catch((e) => !cancelled && setError(e?.message ?? "Couldn't load audit trail."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, rows, loading, sessionId, fetcher]);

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
      toast.success("Audit CSV downloaded", {
        description: `${filtered.length} row${filtered.length === 1 ? "" : "s"} · ${filename}`,
      });
    } catch (err: any) {
      toast.error("CSV export failed", { description: err?.message ?? "Try again." });
    }
  }

  const selectCls =
    "rounded-lg border border-border bg-background px-2 py-1 text-[11px] text-pearl focus:border-emerald-glow focus:outline-none";

  return (
    <section
      aria-label="RSVP audit trail"
      className="rounded-3xl border border-border bg-card"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="rsvp-audit-body"
        className="flex w-full items-center justify-between gap-3 rounded-3xl px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
      >
        <span className="flex items-center gap-2">
          <History className="h-4 w-4 text-mist" aria-hidden />
          <span className="font-display text-sm font-bold text-pearl">
            RSVP audit trail
          </span>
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
              Range
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as RangeFilter)}
                className={selectCls}
                aria-label="Filter by date range"
              >
                <option value="all">All time</option>
                <option value="24h">Last 24h</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist">
              Type
              <select
                value={fieldFilter}
                onChange={(e) => setFieldFilter(e.target.value as FieldFilter)}
                className={selectCls}
                aria-label="Filter by change type"
              >
                <option value="all">All</option>
                <option value="rsvp">RSVP only</option>
                <option value="settings">Settings only</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist">
              Status
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className={selectCls}
                aria-label="Filter by RSVP status"
                disabled={fieldFilter === "settings"}
              >
                <option value="all">All</option>
                <option value="in">In</option>
                <option value="late">Late</option>
                <option value="en_route">On the way</option>
                <option value="out">Out</option>
                <option value="pending">Pending</option>
              </select>
            </label>
            <button
              type="button"
              onClick={onExport}
              disabled={filtered.length === 0}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow disabled:opacity-50"
              aria-label="Export filtered audit trail as CSV"
            >
              <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
            </button>
          </div>

          {loading && (
            <div className="flex items-center gap-2 py-4 text-xs text-mist">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]" aria-hidden />
              Loading history…
            </div>
          )}
          {error && (
            <p role="alert" className="py-3 text-xs text-coral">
              {error}
            </p>
          )}
          {!loading && !error && rows && filtered.length === 0 && (
            <p className="py-3 text-xs text-mist">
              {rows.length === 0
                ? "No RSVP activity yet."
                : "No entries match these filters."}
            </p>
          )}
          {!loading && !error && filtered.length > 0 && (
            <ol className="divide-y divide-border">
              {filtered.map((r) => (
                <li
                  key={r.id}
                  className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  {r.actor_avatar ? (
                    <img
                      src={r.actor_avatar}
                      alt=""
                      className="h-7 w-7 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden
                      className="h-7 w-7 shrink-0 rounded-full bg-border"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-pearl">
                      {r.actor_name ?? "Player"}
                    </p>
                    <p className="text-[11px] text-mist">
                      {r.field === "rsvp" ? (
                        <>
                          <span className="rounded bg-background px-1.5 py-0.5 text-[10px] text-mist">
                            {chipFor(r.field, r.prev_value)}
                          </span>{" "}
                          <span aria-hidden>→</span>{" "}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              r.new_value === "en_route"
                                ? "bg-emerald-glow/20 text-emerald-glow"
                                : "bg-emerald-core/15 text-emerald-glow"
                            }`}
                          >
                            {chipFor(r.field, r.new_value)}
                          </span>
                        </>
                      ) : (
                        r.summary
                      )}
                    </p>
                  </div>
                  <time
                    dateTime={r.created_at}
                    className="shrink-0 text-[10px] text-mist"
                  >
                    {relTime(r.created_at)}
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
