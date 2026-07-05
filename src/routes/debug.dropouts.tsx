/**
 * Staff-only Dropout Debug screen.
 *
 * Lists every session_participants row for the current viewer whose
 * status is in the dropout set (left / kicked / cancelled) — even if the
 * session has ended and is no longer visible in My Sessions. Used to
 * verify:
 *   1. After leaving/being removed, the session no longer appears in My
 *      Sessions (this list is the only place it still shows).
 *   2. The PremiumSessionCard banner would render the correct copy
 *      ("You left this session" vs "You were removed") — this page
 *      previews the exact strings for each row.
 *   3. The host roster "Left / Removed" bucket counts (cross-check with
 *      /sessions/$id/host) — the same status set is the source of truth.
 */
import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { listMyDropoutSessions } from "@/lib/dropouts.functions";
import { formatSessionRange } from "@/lib/format-datetime";
import { downloadCSV } from "@/lib/admin-export";

export const Route = createFileRoute("/debug/dropouts")({
  head: () => ({
    meta: [
      { title: "Dropout Audit — ILWIR (staff)" },
      { name: "description", content: "Staff-only audit of left / kicked / cancelled participant rows." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: DropoutsGate,
});

function DropoutsGate() {
  const { isStaff, isAdmin, loading } = useStaffLens() as any;
  if (loading) {
    return <div className="min-h-screen bg-onyx p-6 text-sm text-mist">Checking access…</div>;
  }
  if (!isAdmin && !isStaff) {
    return (
      <div className="min-h-screen bg-onyx p-6 text-pearl">
        <h1 className="font-display text-xl font-bold">Restricted</h1>
        <p className="mt-2 text-sm text-mist">Staff-only developer tool.</p>
        <Link to="/" className="mt-4 inline-block text-sm text-emerald-glow underline">
          Back to home
        </Link>
      </div>
    );
  }
  return <DropoutsAudit />;
}

function bannerFor(status: "left" | "kicked" | "cancelled"): {
  title: string;
  subtext: string;
} {
  if (status === "kicked") {
    return {
      title: "You were removed",
      subtext: "A host removed you from this session.",
    };
  }
  if (status === "left") {
    return {
      title: "You left this session",
      subtext: "You can request to rejoin while it's still open.",
    };
  }
  return {
    title: "Session cancelled",
    subtext: "The host cancelled this session.",
  };
}

function DropoutsAudit() {
  const fetchDropouts = useServerFn(listMyDropoutSessions);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["debug", "dropouts"],
    queryFn: () => fetchDropouts({ data: {} }),
  });

  const rows = data?.rows ?? [];
  const counts = data?.counts ?? { left: 0, kicked: 0, cancelled: 0, total: 0 };

  return (
    <div className="min-h-screen bg-background p-5 text-pearl">
      <header className="mb-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
          Debug · Staff only
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Dropout Audit</h1>
        <p className="mt-1 text-sm text-mist">
          Sessions where your participant status is <code>left</code>,{" "}
          <code>kicked</code>, or <code>cancelled</code>. These rows should
          <em> not</em> appear in My Sessions once the session has ended, and
          the card banner text is previewed below.
        </p>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="Left" value={counts.left} tone="left" />
        <StatCard label="Kicked" value={counts.kicked} tone="kicked" />
        <StatCard label="Cancelled" value={counts.cancelled} tone="cancelled" />
        <StatCard label="Total" value={counts.total} tone="total" />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-full border border-mist/20 bg-onyx/60 px-3 py-1 text-xs text-pearl hover:border-emerald-core/50 disabled:opacity-50"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
        <button
          type="button"
          onClick={() => {
            const header = [
              "session_id",
              "title",
              "sport",
              "session_status",
              "my_status",
              "start_at",
              "end_at",
              "banner_title",
              "banner_subtext",
              "count_left",
              "count_kicked",
              "count_cancelled",
              "count_total",
            ];
            const body = rows.map((r) => {
              const b = bannerFor(r.my_status);
              return [
                r.session_id,
                r.title,
                r.sport ?? "",
                r.session_status ?? "",
                r.my_status,
                r.start_at ?? "",
                r.end_at ?? "",
                b.title,
                b.subtext,
                counts.left,
                counts.kicked,
                counts.cancelled,
                counts.total,
              ];
            });
            const stamp = new Date().toISOString().replace(/[:.]/g, "-");
            downloadCSV(`dropouts-${stamp}.csv`, [header, ...body]);
          }}
          disabled={rows.length === 0}
          className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-xs text-emerald-glow hover:border-emerald-core/70 disabled:opacity-50"
        >
          Export CSV
        </button>
        <Link to="/sessions" className="text-xs text-emerald-glow underline">
          Open My Sessions
        </Link>
      </div>

      {isLoading ? (
        <p className="text-sm text-mist">Loading…</p>
      ) : error ? (
        <p className="text-sm text-rose-300">Failed to load: {(error as Error).message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-mist">No dropout rows — you have never left or been removed from a session.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const banner = bannerFor(r.my_status);
            return (
              <li
                key={`${r.session_id}-${r.my_status}`}
                className="rounded-2xl border border-mist/15 bg-onyx/50 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-pearl">
                      {r.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-mist">
                      {r.sport ?? "—"} · session status:{" "}
                      <code>{r.session_status}</code>
                    </p>
                    <p className="mt-0.5 text-[11px] text-mist">
                      {formatSessionRange(r.start_at, r.end_at ?? r.start_at)}
                    </p>
                  </div>
                  <span
                    className={[
                      "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                      r.my_status === "kicked"
                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                        : r.my_status === "left"
                        ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                        : "border-mist/30 bg-mist/10 text-mist",
                    ].join(" ")}
                  >
                    {r.my_status}
                  </span>
                </div>
                <div className="mt-2 rounded-xl border border-mist/15 bg-background/60 p-2">
                  <p className="text-[10px] uppercase tracking-widest text-mist/70">
                    Banner preview
                  </p>
                  <p className="mt-1 text-sm font-semibold text-pearl">
                    {banner.title}
                  </p>
                  <p className="text-[11px] text-mist">{banner.subtext}</p>
                </div>
                <div className="mt-2 flex gap-3 text-[11px]">
                  <Link
                    to="/sessions/$sessionId/info"
                    params={{ sessionId: r.session_id }}
                    className="text-emerald-glow underline"
                  >
                    Open session
                  </Link>
                  <Link
                    to="/sessions/$sessionId/host"
                    params={{ sessionId: r.session_id }}
                    className="text-emerald-glow/80 underline"
                  >
                    Host roster
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "left" | "kicked" | "cancelled" | "total";
}) {
  const cls =
    tone === "kicked"
      ? "border-rose-400/40 bg-rose-500/10 text-rose-200"
      : tone === "left"
      ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
      : tone === "cancelled"
      ? "border-mist/30 bg-mist/10 text-mist"
      : "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow";
  return (
    <div className={`rounded-2xl border p-3 ${cls}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.25em] opacity-80">
        {label}
      </p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
    </div>
  );
}
