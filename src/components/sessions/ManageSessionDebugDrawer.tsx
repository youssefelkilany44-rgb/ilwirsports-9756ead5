/**
 * ManageSessionDebugDrawer — admin-only drawer that surfaces the in-memory
 * manage-session log (lock mutations, realtime `sessions` payloads, and
 * TanStack Query cache patches / invalidations) for a specific session.
 *
 * Not exposed to non-staff users. Rendered by the session detail route
 * behind a `useStaffPermissions().isAdmin` gate.
 */
import { useEffect, useState } from "react";
import { Bug, X, Trash2 } from "lucide-react";
import {
  getManageSessionLog,
  subscribeManageSessionLog,
  clearManageSessionLog,
  type ManageSessionLogEntry,
} from "@/lib/debug/manage-session-log";

const KIND_TONE: Record<string, string> = {
  "lock:mutate": "text-amber-200 border-amber-300/40 bg-amber-500/10",
  "lock:success": "text-emerald-200 border-emerald-300/40 bg-emerald-500/10",
  "lock:error": "text-rose-200 border-rose-300/40 bg-rose-500/10",
  "realtime:sessions": "text-sky-200 border-sky-300/40 bg-sky-500/10",
  "cache:patch": "text-violet-200 border-violet-300/40 bg-violet-500/10",
  "cache:invalidate": "text-mist border-white/15 bg-white/5",
};

function fmtTs(ts: number) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function ManageSessionDebugDrawer({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ManageSessionLogEntry[]>(() =>
    getManageSessionLog(sessionId),
  );

  useEffect(() => {
    setEntries(getManageSessionLog(sessionId));
    return subscribeManageSessionLog(() => {
      setEntries(getManageSessionLog(sessionId));
    });
  }, [sessionId]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[calc(var(--bottom-nav-h)+1rem)] right-3 z-40 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/70 text-mist shadow-lg backdrop-blur-md hover:text-pearl"
        title="Admin: manage-session debug log"
        aria-label="Open manage-session debug drawer"
      >
        <Bug className="h-4 w-4" />
        {entries.length > 0 ? (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-black">
            {entries.length > 99 ? "99+" : entries.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Manage-session debug log"
          className="fixed inset-x-0 bottom-0 z-50 max-h-[75vh] rounded-t-2xl border-t border-white/10 bg-background/95 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-pearl">Manage-session debug</p>
              <p className="truncate text-[11px] text-mist">
                Session <code className="font-mono">{sessionId.slice(0, 8)}…</code> ·{" "}
                {entries.length} events
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => clearManageSessionLog(sessionId)}
                className="grid h-8 w-8 place-items-center rounded-full text-mist hover:text-pearl"
                title="Clear this session's log"
                aria-label="Clear log"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-mist hover:text-pearl"
                aria-label="Close debug drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[62vh] overflow-y-auto px-4 py-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
            {entries.length === 0 ? (
              <p className="py-8 text-center text-[12px] text-mist">
                No events yet. Trigger a Lock/Reopen or a session edit.
              </p>
            ) : (
              <ol className="space-y-2">
                {entries.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-xl border border-white/10 bg-card/40 p-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${KIND_TONE[e.kind] ?? "border-white/15 text-mist"}`}
                      >
                        {e.kind}
                      </span>
                      <span className="font-mono text-[10px] text-mist">{fmtTs(e.ts)}</span>
                    </div>
                    {e.detail && Object.keys(e.detail).length > 0 ? (
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[10px] text-mist/90">
                        {JSON.stringify(e.detail, null, 2)}
                      </pre>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
