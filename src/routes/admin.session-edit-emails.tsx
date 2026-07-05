import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  listSessionEditEvents,
  type SessionEditEvent,
} from "@/lib/admin/session-edit-events.functions";

export const Route = createFileRoute("/admin/session-edit-emails")({
  head: () => ({
    meta: [
      { title: "Session Edit Notifications · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SessionEditEmailsPage,
});

const STATUS_COLOR: Record<string, string> = {
  sent: "text-emerald-300",
  queued: "text-sky-300",
  skipped: "text-amber-300",
  failed: "text-rose-300",
};

type EventType = "" | "reschedule" | "venue" | "cancel";
type Template = "" | "session-rescheduled" | "venue-update" | "session-cancelled";

function toCsv(events: SessionEditEvent[]): string {
  const rows: string[][] = [
    [
      "event_created_at",
      "session_id",
      "session_title",
      "field",
      "summary",
      "template_name",
      "recipient_email",
      "recipient_user_id",
      "status",
      "reason",
      "idempotency_key",
      "dispatch_created_at",
      "fcm_total",
      "fcm_ok",
      "fcm_failed",
      "fcm_invalid_token",
    ],
  ];
  for (const ev of events) {
    if (ev.dispatches.length === 0) {
      rows.push([
        ev.created_at,
        ev.session_id,
        ev.session_title ?? "",
        ev.field,
        ev.summary,
        "",
        "",
        "",
        "no_dispatch",
        "",
        "",
        "",
        String(ev.fcm.total),
        String(ev.fcm.ok),
        String(ev.fcm.failed),
        String(ev.fcm.invalid_token),
      ]);
      continue;
    }
    for (const d of ev.dispatches) {
      rows.push([
        ev.created_at,
        ev.session_id,
        ev.session_title ?? "",
        ev.field,
        ev.summary,
        d.template_name,
        d.recipient_email ?? "",
        d.recipient_user_id ?? "",
        d.status,
        d.reason ?? "",
        d.idempotency_key ?? "",
        d.created_at,
        String(ev.fcm.total),
        String(ev.fcm.ok),
        String(ev.fcm.failed),
        String(ev.fcm.invalid_token),
      ]);
    }
  }
  const esc = (v: string) =>
    /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

function download(name: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SessionEditEmailsPage() {
  const fetchEvents = useServerFn(listSessionEditEvents);
  const [sessionId, setSessionId] = useState("");
  const [eventType, setEventType] = useState<EventType>("");
  const [template, setTemplate] = useState<Template>("");
  const [player, setPlayer] = useState("");
  const [sinceIso, setSinceIso] = useState("");
  const [untilIso, setUntilIso] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const filters = {
    session_id: sessionId.trim() || undefined,
    event_type: eventType || undefined,
    template: template || undefined,
    player: player.trim() || undefined,
    since_iso: sinceIso ? new Date(sinceIso).toISOString() : undefined,
    until_iso: untilIso ? new Date(untilIso).toISOString() : undefined,
    page,
    page_size: pageSize,
  };

  const q = useQuery({
    queryKey: ["admin", "session-edit-events", filters],
    queryFn: () => fetchEvents({ data: filters as any }),
  });

  const events = q.data?.events ?? [];
  const total = q.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-pearl">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Session Edit Notifications</h1>
          <p className="mt-1 text-sm text-mist">
            Host session edit events (reschedule / venue / cancel) with email
            dispatches (source=host) + FCM push results.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            download(
              `session-edit-emails-${Date.now()}.csv`,
              toCsv(events),
            )
          }
          disabled={events.length === 0}
          className="rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-amber-100 hover:bg-amber-500/20 disabled:opacity-40"
        >
          Export CSV
        </button>
      </header>

      <div className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/5 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <input
          value={sessionId}
          onChange={(e) => {
            setPage(1);
            setSessionId(e.target.value);
          }}
          placeholder="Session ID (uuid)"
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        />
        <select
          value={eventType}
          onChange={(e) => {
            setPage(1);
            setEventType(e.target.value as EventType);
          }}
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        >
          <option value="">All event types</option>
          <option value="reschedule">Reschedule</option>
          <option value="venue">Venue</option>
          <option value="cancel">Cancel</option>
        </select>
        <select
          value={template}
          onChange={(e) => {
            setPage(1);
            setTemplate(e.target.value as Template);
          }}
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        >
          <option value="">All templates</option>
          <option value="session-rescheduled">session-rescheduled</option>
          <option value="venue-update">venue-update</option>
          <option value="session-cancelled">session-cancelled</option>
        </select>
        <input
          value={player}
          onChange={(e) => {
            setPage(1);
            setPlayer(e.target.value);
          }}
          placeholder="Player email or UUID"
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        />
        <input
          type="datetime-local"
          value={sinceIso}
          onChange={(e) => {
            setPage(1);
            setSinceIso(e.target.value);
          }}
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        />
        <input
          type="datetime-local"
          value={untilIso}
          onChange={(e) => {
            setPage(1);
            setUntilIso(e.target.value);
          }}
          className="rounded-md border border-white/10 bg-black/30 px-2 py-1.5 text-xs"
        />
      </div>

      {q.isLoading && <p className="text-sm text-mist">Loading…</p>}
      {q.error && (
        <p className="text-sm text-rose-300">{(q.error as Error).message}</p>
      )}

      <ul className="space-y-4">
        {events.map((ev, i) => (
          <li
            key={`${ev.session_id}-${ev.created_at}-${i}`}
            className="rounded-xl border border-white/10 bg-white/5 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {ev.session_title ?? ev.session_id}
                </p>
                <p className="text-xs text-mist">{ev.summary}</p>
                <p className="mt-1 text-[11px] uppercase tracking-widest text-mist/70">
                  {ev.field} · {new Date(ev.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs text-mist">
                <div>
                  FCM {ev.fcm.ok}/{ev.fcm.total}
                  {ev.fcm.failed > 0 && (
                    <span className="text-rose-300">
                      {" "}
                      · {ev.fcm.failed} failed
                    </span>
                  )}
                  {ev.fcm.invalid_token > 0 && (
                    <span className="text-amber-300">
                      {" "}
                      · {ev.fcm.invalid_token} invalid
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSessionId(ev.session_id);
                    setPage(1);
                  }}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-widest hover:bg-white/10"
                >
                  Audit this session
                </button>
              </div>
            </div>

            {ev.dispatches.length === 0 ? (
              <p className="mt-3 text-xs text-amber-300">
                No email dispatch rows within 5 min of this edit.
              </p>
            ) : (
              <div className="mt-3 overflow-hidden rounded-lg border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 text-[10px] uppercase tracking-widest text-mist">
                    <tr>
                      <th className="px-2 py-1">Template</th>
                      <th className="px-2 py-1">Recipient</th>
                      <th className="px-2 py-1">Status</th>
                      <th className="px-2 py-1">Reason</th>
                      <th className="px-2 py-1">Idempotency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ev.dispatches.map((d, di) => (
                      <tr key={di} className="border-t border-white/5">
                        <td className="px-2 py-1">{d.template_name}</td>
                        <td className="px-2 py-1">
                          {d.recipient_email ?? d.recipient_user_id}
                        </td>
                        <td
                          className={`px-2 py-1 font-semibold ${
                            STATUS_COLOR[d.status] ?? ""
                          }`}
                        >
                          {d.status}
                        </td>
                        <td className="px-2 py-1 text-mist">
                          {d.reason ?? "—"}
                        </td>
                        <td className="px-2 py-1 font-mono text-[10px] text-mist/70">
                          {d.idempotency_key ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </li>
        ))}
        {q.data && events.length === 0 && (
          <li className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-mist">
            No session edit events matching the current filters.
          </li>
        )}
      </ul>

      <nav className="mt-6 flex items-center justify-between text-xs text-mist">
        <span>
          Page {page} of {totalPages} · {total} events
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-white/10 bg-white/5 px-3 py-1 uppercase tracking-widest hover:bg-white/10 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-white/10 bg-white/5 px-3 py-1 uppercase tracking-widest hover:bg-white/10 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </nav>
    </main>
  );
}
