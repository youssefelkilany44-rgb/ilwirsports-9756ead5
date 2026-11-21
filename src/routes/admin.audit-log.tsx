import { csvSpreadsheetCell } from "@/lib/csv-safe";
import { createFileRoute } from "@tanstack/react-router";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listAdminAuditLog } from "@/lib/admin/login-audit.functions";
import { AdminPager } from "@/components/admin/AdminPager";
import { ScrollText, RefreshCw, Download } from "lucide-react";

export const Route = createFileRoute("/admin/audit-log")({
  head: () => ({
    meta: [{ title: "Admin Audit Log · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AdminAuditLogPage,
});

const OUTCOMES = ["all", "success", "access_denied", "role_check_failed", "redirected"] as const;
const ROLE_RESULTS = ["all", "isStaff:true", "isStaff:false"] as const;

const COMMON_TZS = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Madrid",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
];

function csvEscape(v: unknown): string {
  const s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return csvSpreadsheetCell(s);
}

function downloadCsv(filename: string, rows: any[]) {
  const header = [
    "created_at",
    "actor_email",
    "actor_id",
    "action",
    "outcome",
    "method",
    "isStaff",
    "roles",
    "redirectedTo",
    "resource_type",
    "resource_id",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    const m = r.metadata ?? {};
    lines.push(
      [
        r.created_at,
        r.actor_email,
        r.actor_id,
        r.action,
        m.outcome,
        m.method,
        m.isStaff,
        Array.isArray(m.roles) ? m.roles.join("|") : m.roles,
        m.redirectedTo,
        r.resource_type,
        r.resource_id,
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Interpret a YYYY-MM-DD value as local midnight in the given IANA timezone. */
function zonedDayBoundaryUtc(dateStr: string, tz: string, endOfDay = false): Date | null {
  if (!dateStr) return null;
  // Build "YYYY-MM-DDTHH:mm:00" and resolve offset for that wall-clock in tz.
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  const hh = endOfDay ? 23 : 0;
  const mm = endOfDay ? 59 : 0;
  const ss = endOfDay ? 59 : 0;
  // Compute offset by formatting a UTC date in tz and diffing.
  const guessUtc = Date.UTC(y, m - 1, d, hh, mm, ss);
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = dtf.formatToParts(new Date(guessUtc)).reduce<Record<string, string>>((a, p) => {
      if (p.type !== "literal") a[p.type] = p.value;
      return a;
    }, {});
    const asUtcOfTz = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const offset = asUtcOfTz - guessUtc;
    return new Date(guessUtc - offset);
  } catch {
    return new Date(guessUtc);
  }
}

const AUDIT_PAGE_SIZE = 50;

function AdminAuditLogPage() {
  const fn = useServerFn(listAdminAuditLog);
  const [action, setAction] = useState<string>("admin_login_attempt");
  const [search, setSearch] = useState("");
  const [user, setUser] = useState("");
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>("all");
  const [roleResult, setRoleResult] = useState<(typeof ROLE_RESULTS)[number]>("all");
  const [redirectDest, setRedirectDest] = useState("");
  const [tz, setTz] = useState<string>(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  });
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);

  const fromIso = useMemo(() => zonedDayBoundaryUtc(from, tz, false)?.toISOString(), [from, tz]);
  const toIso = useMemo(() => zonedDayBoundaryUtc(to, tz, true)?.toISOString(), [to, tz]);
  const rangeError = useMemo(() => {
    if (fromIso && toIso && fromIso > toIso)
      return "From date is after To date — showing no results.";
    return null;
  }, [fromIso, toIso]);

  // 021 T030: one page per request; the exact total is the count of the server filters (action and date range).
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-audit-log", action, fromIso, toIso, offset],
    queryFn: () =>
      fn({
        data: { action: action || undefined, limit: AUDIT_PAGE_SIZE, offset, from: fromIso, to: toIso },
      }),
    staleTime: 0,
    refetchOnWindowFocus: true,
    enabled: !rangeError,
  });

  const rows = data?.rows ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const userQ = user.trim().toLowerCase();
    const redirQ = redirectDest.trim().toLowerCase();
    const fromUtc = zonedDayBoundaryUtc(from, tz, false)?.getTime();
    const toUtc = zonedDayBoundaryUtc(to, tz, true)?.getTime();
    return rows.filter((r: any) => {
      const m = r.metadata ?? {};
      const ts = new Date(r.created_at).getTime();
      if (fromUtc != null && ts < fromUtc) return false;
      if (toUtc != null && ts > toUtc) return false;
      if (outcome !== "all" && m.outcome !== outcome) return false;
      if (roleResult === "isStaff:true" && m.isStaff !== true) return false;
      if (roleResult === "isStaff:false" && m.isStaff !== false) return false;
      if (
        userQ &&
        ![r.actor_email, r.actor_id].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(userQ),
        )
      )
        return false;
      if (
        redirQ &&
        !String(m.redirectedTo ?? "")
          .toLowerCase()
          .includes(redirQ)
      )
        return false;
      if (!q) return true;
      return [
        r.actor_email,
        r.actor_id,
        r.action,
        m.outcome,
        m.method,
        (m.roles ?? []).join(","),
        m.redirectedTo,
      ]
        .filter(Boolean)
        .some((v: any) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, user, outcome, roleResult, redirectDest, from, to, tz]);

  return (
    <div className="p-5 md:p-8">
      <AdminSurfaceGuide routePattern="/admin/audit-log" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Security
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-foreground">
            <ScrollText className="h-5 w-5" /> Admin audit log
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Admin login attempts, role checks, redirect outcomes. {filtered.length} of {rows.length}{" "}
            entries on this page · TZ {tz}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:border-emerald-400/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button
            onClick={() =>
              downloadCsv(`admin-audit-${new Date().toISOString().slice(0, 10)}.csv`, filtered)
            }
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:border-emerald-400/40 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> CSV (this page)
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7">
        <input
          placeholder="Search any field…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
          data-testid="audit-search"
        />
        <input
          placeholder="User (email or id)"
          value={user}
          onChange={(e) => setUser(e.target.value)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
          data-testid="audit-user"
        />
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as any)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          data-testid="audit-outcome"
        >
          {OUTCOMES.map((o) => (
            <option key={o} value={o}>
              outcome: {o}
            </option>
          ))}
        </select>
        <select
          value={roleResult}
          onChange={(e) => setRoleResult(e.target.value as any)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          data-testid="audit-role-result"
        >
          {ROLE_RESULTS.map((o) => (
            <option key={o} value={o}>
              role check: {o}
            </option>
          ))}
        </select>
        <input
          placeholder="Redirect destination"
          value={redirectDest}
          onChange={(e) => setRedirectDest(e.target.value)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
          data-testid="audit-redirect"
        />
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setOffset(0);
          }}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        >
          <option value="">All actions</option>
          <option value="admin_login_attempt">admin_login_attempt</option>
          <option value="play_page.config.update">play_page.config.update</option>
          <option value="play_page.sponsor.update">play_page.sponsor.update</option>
        </select>
        <select
          value={tz}
          onChange={(e) => setTz(e.target.value)}
          className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          data-testid="audit-tz"
        >
          {[tz, ...COMMON_TZS.filter((t) => t !== tz)].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <div className="col-span-2 flex items-center gap-1 md:col-span-2 lg:col-span-2">
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground">From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground">To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setOffset(0);
            }}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
        </div>
      </div>

      {error && (
        <p className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {(error as Error).message}
        </p>
      )}
      {rangeError && (
        <p className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
          {rangeError}
        </p>
      )}
      {isLoading ? (
        <div className="mt-8 h-40 rounded-xl border border-border bg-emerald-500/[0.02]" />
      ) : (
        <>
        {data && (
          <AdminPager
            offset={offset}
            limit={AUDIT_PAGE_SIZE}
            total={data.total}
            rowCount={rows.length}
            onPage={setOffset}
          />
        )}
        <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full text-left text-xs text-foreground/80">
            <thead className="bg-emerald-500/[0.04] text-[10px] uppercase tracking-widest text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When ({tz})</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Outcome</th>
                <th className="px-3 py-2">Role check</th>
                <th className="px-3 py-2">Redirect</th>
                <th className="px-3 py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    No entries match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((r: any) => {
                  const m = r.metadata ?? {};
                  const tone =
                    m.outcome === "success"
                      ? "text-emerald-300"
                      : m.outcome === "access_denied" || m.outcome === "role_check_failed"
                        ? "text-rose-300"
                        : "text-muted-foreground";
                  const when = (() => {
                    try {
                      return new Date(r.created_at).toLocaleString(undefined, { timeZone: tz });
                    } catch {
                      return new Date(r.created_at).toLocaleString();
                    }
                  })();
                  return (
                    <tr key={r.id} className="border-t border-border">
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{when}</td>
                      <td className="px-3 py-2">
                        <div>{r.actor_email ?? "—"}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {r.actor_id?.slice(0, 8)}
                        </div>
                      </td>
                      <td className="px-3 py-2">{r.action}</td>
                      <td className={`px-3 py-2 font-medium ${tone}`}>{m.outcome ?? "—"}</td>
                      <td className="px-3 py-2">
                        {m.isStaff === true ? "staff" : m.isStaff === false ? "not staff" : "—"}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{m.redirectedTo ?? "—"}</td>
                      <td className="px-3 py-2">
                        <code className="text-[10px] text-muted-foreground">
                          {JSON.stringify({ method: m.method, roles: m.roles })}
                        </code>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
