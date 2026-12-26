/**
 * T070 — `/admin/sessions`: the all-sessions index.
 *
 * Why this page exists: every other admin surface answers a question about one
 * thing you already named (one order, one league, one product). Nothing
 * answered "what is running, where, and which ones need cancelling" — so an
 * operator had to arrive holding an id. This is the index, with search, status,
 * city and date filters, a roster drawer, and cancel-with-reason.
 *
 * Cancel is deliberately a two-step: the reason is required by
 * `cancelStaffSession` (min 3 chars, server-enforced) and the roster drawer
 * shows `paidCount` first, because cancelling a session that already took money
 * is a refund event, not a scheduling tidy-up.
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarX2, Check, Copy, Search, Users } from "lucide-react";
import {
  listStaffSessions,
  getStaffSessionRoster,
  SESSION_STATUSES,
  type SessionStatusFilter,
} from "@/lib/admin-sessions-list.functions";
import { cancelStaffSession } from "@/lib/staff-surfaces.functions";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/admin/sessions")({
  component: AdminSessionsPage,
});

type SessionRow = {
  id: string;
  title: string;
  status: string;
  city: string | null;
  capacity: number | null;
  fee_cents: number | null;
  currency: string | null;
  start_at: string | null;
  end_at: string | null;
  host_id: string;
};

function statusTone(status: string): string {
  switch (status) {
    case "open":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
    case "full":
      return "border-gold/30 bg-gold/10 text-gold";
    case "cancelled":
      return "border-rose-500/30 bg-rose-500/10 text-rose-300";
    case "completed":
      return "border-white/10 bg-white/[0.04] text-mist";
    default:
      return "border-sky-500/30 bg-sky-500/10 text-sky-300";
  }
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function AdminSessionsPage() {
  const listFn = useServerFn(listStaffSessions);
  const rosterFn = useServerFn(getStaffSessionRoster);
  const cancelFn = useServerFn(cancelStaffSession);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SessionStatusFilter>("all");
  const [city, setCity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openRoster, setOpenRoster] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SessionRow | null>(null);
  const [reason, setReason] = useState("");

  const filters = { search, status, city, from, to };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-sessions", filters],
    queryFn: () => listFn({ data: filters }) as Promise<any>,
  });

  const roster = useQuery({
    queryKey: ["admin-session-roster", openRoster],
    enabled: !!openRoster,
    queryFn: () => rosterFn({ data: { sessionId: openRoster! } }) as Promise<any>,
  });

  const cancel = useMutation({
    mutationFn: async (input: { sessionId: string; reason: string }) =>
      cancelFn({ data: input }) as Promise<any>,
    onSuccess: () => {
      toast.success("Session cancelled");
      setCancelTarget(null);
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["admin-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["admin-session-roster"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Cancel failed"),
  });

  const rows: SessionRow[] = data?.rows ?? [];
  const cities: string[] = data?.cities ?? [];
  const reasonTooShort = reason.trim().length < 3;

  return (
    <div className="px-4 pb-16 pt-8 md:px-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="font-display text-2xl font-black text-foreground">Sessions</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Every session, newest first. Cancel requires a reason and is audited.
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <label className="relative sm:col-span-2">
            <span className="sr-only">Search sessions by title</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title"
              aria-label="Search sessions by title"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm"
            />
          </label>

          <label>
            <span className="sr-only">Filter by status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SessionStatusFilter)}
              aria-label="Filter by status"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-sm"
            >
              <option value="all">All statuses</option>
              {SESSION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="sr-only">Filter by city</span>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              aria-label="Filter by city"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-sm"
            >
              <option value="">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <div className="flex gap-2">
            <label className="flex-1">
              <span className="sr-only">From date</span>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="From date"
                className="min-h-[44px] w-full rounded-xl border border-border bg-card px-2 text-xs"
              />
            </label>
            <label className="flex-1">
              <span className="sr-only">To date</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="To date"
                className="min-h-[44px] w-full rounded-xl border border-border bg-card px-2 text-xs"
              />
            </label>
          </div>
        </div>

        <div className="mt-4">
          <StoreAdminSurfaceState
            surfaceId="admin-sessions"
            surfaceName="sessions"
            isLoading={isLoading}
            error={error}
            isEmpty={!isLoading && !error && rows.length === 0}
            emptyTitle="No sessions match these filters"
            emptyMessage="Widen the date range or clear the search. Every session ever created is listed here."
            onRetry={() => refetch()}
          >
            <p className="mb-2 text-[11px] text-muted-foreground" data-testid="admin-sessions-count">
              {data?.total ?? 0} session{(data?.total ?? 0) === 1 ? "" : "s"}
            </p>
            <ul className="space-y-2" role="list" aria-label="Sessions">
              {rows.map((s) => (
                <li key={s.id} data-testid="admin-session-row">
                  <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="min-w-0 w-full sm:flex-1">
                      <p className="break-words text-sm font-semibold leading-snug text-foreground">{s.title}</p>
                      <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                        {formatWhen(s.start_at)}
                        {s.city ? ` · ${s.city}` : ""}
                        {s.capacity ? ` · ${s.capacity} seats` : ""}
                        {s.fee_cents ? ` · ${(s.fee_cents / 100).toFixed(2)} ${s.currency ?? ""}` : ""}
                      </p>
                      {/* Finished sessions drop out of the public list, so the
                          row is the only place an operator can get a shareable
                          link for one. Read-only: two buttons, no navigation. */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <code className="max-w-full break-all rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {shareUrl.sessionById(s.id)}
                        </code>
                        <SessionLinkCopyButton
                          label="Copy link"
                          value={shareUrl.sessionById(s.id)}
                          testId="admin-session-copy-url"
                        />
                        <SessionLinkCopyButton
                          label="Copy review link"
                          value={`${shareUrl.sessionById(s.id)}/review`}
                          testId="admin-session-copy-review-url"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <span
                      data-testid="admin-session-status"
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] ${statusTone(s.status)}`}
                    >
                      {s.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenRoster(openRoster === s.id ? null : s.id)}
                      aria-expanded={openRoster === s.id}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border px-3 text-xs"
                    >
                      <Users className="h-3.5 w-3.5" /> Roster
                    </button>
                    <button
                      type="button"
                      disabled={s.status === "cancelled" || s.status === "completed"}
                      onClick={() => {
                        setCancelTarget(s);
                        setReason("");
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-400/40 px-3 text-xs text-rose-200 hover:bg-rose-500/10 disabled:opacity-40"
                    >
                      <CalendarX2 className="h-3.5 w-3.5" /> Cancel
                    </button>
                    </div>
                  </div>

                  {openRoster === s.id && (
                    <div
                      data-testid="admin-session-roster"
                      className="mt-2 rounded-2xl border border-border/60 bg-card/40 p-3"
                    >
                      {roster.isLoading && (
                        <p className="text-xs text-muted-foreground">Loading roster…</p>
                      )}
                      {roster.error && (
                        <p role="alert" className="text-xs text-rose-200">
                          Could not load the roster.
                        </p>
                      )}
                      {roster.data && (
                        <>
                          <p className="text-[11px] text-muted-foreground">
                            {roster.data.participants.length} participant
                            {roster.data.participants.length === 1 ? "" : "s"}
                            {roster.data.paidCount > 0
                              ? ` · ${roster.data.paidCount} already paid — cancelling is a refund event`
                              : ""}
                          </p>
                          <ul className="mt-2 space-y-1" role="list" aria-label="Participants">
                            {roster.data.participants.map((p: any) => (
                              <li
                                key={p.user_id}
                                data-testid="admin-session-participant"
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="truncate">
                                  {p.profile?.display_name ?? p.user_id.slice(0, 8)}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                                  {p.status}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </StoreAdminSurfaceState>
        </div>
      </div>

      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cancel session"
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-background p-5">
            <h2 className="font-display text-lg font-bold text-foreground">Cancel session</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              “{cancelTarget.title}”. Participants are notified and the reason is audited.
            </p>
            <label className="mt-3 block">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Reason (required)
              </span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                aria-label="Cancellation reason"
                aria-invalid={reason.length > 0 && reasonTooShort}
                className="mt-1 w-full rounded-xl border border-border bg-card p-2 text-sm"
              />
            </label>
            {reason.length > 0 && reasonTooShort && (
              <p className="mt-1 text-[11px] text-rose-300">
                At least 3 characters — the reason is stored on the audit row.
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-border px-4 text-xs"
              >
                Keep session
              </button>
              <button
                type="button"
                disabled={reasonTooShort || cancel.isPending}
                onClick={() =>
                  cancel.mutate({ sessionId: cancelTarget.id, reason: reason.trim() })
                }
                className="inline-flex min-h-[44px] items-center rounded-xl border border-rose-400/50 bg-rose-500/20 px-4 text-xs font-semibold text-rose-100 disabled:opacity-40"
              >
                {cancel.isPending ? "Cancelling…" : "Cancel session"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Copy-to-clipboard for a session URL. Silent failure is fine: the URL is
 * printed next to the button, so an operator can still select it by hand.
 */
function SessionLinkCopyButton({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10px] text-muted-foreground hover:text-foreground"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : label}
    </button>
  );
}
