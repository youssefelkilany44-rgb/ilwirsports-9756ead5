/**
 * RsvpAuditTrail — host/organizer-only collapsible list of RSVP state
 * changes (and host-setting tweaks) for a session, sourced from the existing
 * session_change_log table. No new analytics, no new tables.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, History, Loader2 } from "lucide-react";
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
  return value;
}

export function RsvpAuditTrail({ sessionId }: { sessionId: string }) {
  const fetcher = useServerFn(getRsvpAuditTrail);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<RsvpAuditEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || rows !== null || loading) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetcher({ data: { session_id: sessionId } })
      .then((r) => {
        if (cancelled) return;
        setRows(r);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e?.message ?? "Couldn't load audit trail.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, rows, loading, sessionId, fetcher]);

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
          {!loading && !error && rows && rows.length === 0 && (
            <p className="py-3 text-xs text-mist">No RSVP activity yet.</p>
          )}
          {!loading && !error && rows && rows.length > 0 && (
            <ol className="divide-y divide-border">
              {rows.map((r) => (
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
                          <span className="rounded bg-emerald-core/15 px-1.5 py-0.5 text-[10px] text-emerald-glow">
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
