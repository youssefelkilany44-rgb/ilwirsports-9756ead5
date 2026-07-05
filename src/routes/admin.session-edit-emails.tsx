import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listSessionEditEvents, type SessionEditEvent } from "@/lib/admin/session-edit-events.functions";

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

function SessionEditEmailsPage() {
  const fetchEvents = useServerFn(listSessionEditEvents);
  const q = useQuery({
    queryKey: ["admin", "session-edit-events"],
    queryFn: () => fetchEvents({ data: { since_hours: 24 * 7, limit: 100 } }),
  });

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 text-pearl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Session Edit Notifications</h1>
        <p className="mt-1 text-sm text-mist">
          Host session edit events (reschedule / venue / cancel) with the
          matching email dispatches (source=host) and FCM push results.
        </p>
      </header>

      {q.isLoading && <p className="text-sm text-mist">Loading…</p>}
      {q.error && (
        <p className="text-sm text-rose-300">
          {(q.error as Error).message}
        </p>
      )}

      <ul className="space-y-4">
        {(q.data?.events ?? []).map((ev: SessionEditEvent, i: number) => (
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
              <div className="text-right text-xs text-mist">
                <div>
                  FCM {ev.fcm.ok}/{ev.fcm.total}
                  {ev.fcm.failed > 0 && (
                    <span className="text-rose-300"> · {ev.fcm.failed} failed</span>
                  )}
                  {ev.fcm.invalid_token > 0 && (
                    <span className="text-amber-300"> · {ev.fcm.invalid_token} invalid</span>
                  )}
                </div>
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
                        <td className="px-2 py-1">{d.recipient_email ?? d.recipient_user_id}</td>
                        <td className={`px-2 py-1 font-semibold ${STATUS_COLOR[d.status] ?? ""}`}>
                          {d.status}
                        </td>
                        <td className="px-2 py-1 text-mist">{d.reason ?? "—"}</td>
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
        {q.data && q.data.events.length === 0 && (
          <li className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-mist">
            No session edit events in the last 7 days.
          </li>
        )}
      </ul>
    </main>
  );
}
