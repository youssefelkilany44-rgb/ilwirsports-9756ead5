/**
 * Player Command Sheet — Activity / Sessions & Clubs / Payments & Orders tabs.
 * Real data only. Every server call is protected (see admin-player-command.functions.ts).
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Info } from "lucide-react";
import { listUserJourney } from "@/lib/admin-user-journey.functions";
import {
  getPlayerActivity,
  getPlayerSessionsAndClubs,
  getPlayerPaymentsAndOrders,
} from "@/lib/admin-player-command.functions";

function fmt(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso ?? "—";
  }
}
function money(cents?: number | null, ccy: string = "MYR"): string {
  if (cents == null) return "—";
  return `${ccy} ${(cents / 100).toFixed(2)}`;
}

function Guide({ title, rows }: { title: string; rows: Array<{ k: string; v: string }> }) {
  return (
    <div className="mt-3 rounded-md border border-emerald-900/30 bg-emerald-950/20 p-3 text-[11px] text-emerald-200/70">
      <div className="mb-1 flex items-center gap-1 font-semibold uppercase tracking-wide text-emerald-200/60">
        <Info className="h-3 w-3" /> {title}
      </div>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.k} className="flex gap-1">
            <dt className="text-emerald-200/50">{r.k}:</dt>
            <dd className="text-emerald-100/80">{r.v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// -----------------------------------------------------------------------------
// ACTIVITY
// -----------------------------------------------------------------------------
export function PccActivityTab({ userId }: { userId: string }) {
  const fn = useServerFn(getPlayerActivity);
  const q = useQuery({
    queryKey: ["pcc-activity", userId],
    queryFn: () => fn({ data: { userId, limit: 200 } }),
  });

  return (
    <div className="mt-4">
      {q.isLoading ? (
        <div className="py-6 text-center text-xs text-emerald-200/50">Loading activity…</div>
      ) : q.isError ? (
        <div className="rounded border border-red-900/40 bg-red-950/30 p-3 text-xs text-red-200">
          Could not load activity: {(q.error as any)?.message ?? "unknown error"}
        </div>
      ) : !q.data?.events?.length ? (
        <div className="rounded border border-emerald-900/40 bg-emerald-950/30 p-4 text-center text-xs text-emerald-200/60">
          No recorded operational activity for this player yet.
        </div>
      ) : (
        <ol className="space-y-1.5">
          {q.data.events.map((e, i) => (
            <li
              key={i}
              className="flex items-start gap-3 rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs"
            >
              <div className="w-32 flex-shrink-0 text-emerald-200/60">{fmt(e.ts)}</div>
              <div className="min-w-0 flex-1">
                <div className="text-emerald-50">{e.action}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-emerald-200/50">
                  <span className="rounded bg-emerald-900/40 px-1 py-0.5 uppercase tracking-wide">
                    {e.source}
                  </span>
                  {e.status && <span>· {e.status}</span>}
                  {e.entity_label && <span>· {e.entity_label}</span>}
                  {e.entity_href && (
                    <Link
                      to={e.entity_href as any}
                      className="inline-flex items-center gap-0.5 text-emerald-300 underline underline-offset-2"
                    >
                      open <ExternalLink className="h-2.5 w-2.5" />
                    </Link>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {q.data?.truncated && (
        <div className="mt-2 text-[10px] text-emerald-200/50">
          Showing latest 200 events. Older records exist in their source tables.
        </div>
      )}
      <Guide
        title="What this shows"
        rows={[
          {
            k: "Sources",
            v: "profiles, session_participants, sessions (hosted), participant_payments, club_members, support_threads, user_suspensions, user_roles, reports (admin/mod only)",
          },
          { k: "Freshness", v: "Live read on open. No cache." },
          {
            k: "Empty means",
            v: "No operational rows exist for this account — not a data outage.",
          },
          {
            k: "Next",
            v: "Deep-link into the canonical page (Payments, Reports, Sessions) for actions.",
          },
        ]}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// SESSIONS & CLUBS
// -----------------------------------------------------------------------------
export function PccSessionsTab({ userId }: { userId: string }) {
  const fn = useServerFn(getPlayerSessionsAndClubs);
  const q = useQuery({
    queryKey: ["pcc-sessions", userId],
    queryFn: () => fn({ data: { userId } }),
  });

  const Row = ({ r, showAttended }: { r: any; showAttended?: boolean }) => (
    <li className="rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-emerald-50">{r.title ?? "Session"}</div>
          <div className="mt-0.5 text-[10px] text-emerald-200/60">
            {fmt(r.start_at)} {r.city ? `· ${r.city}` : ""}
          </div>
          <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
            <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-emerald-100">
              {r.participant_status ?? "—"}
            </span>
            {r.rsvp_status && (
              <span className="rounded bg-emerald-900/30 px-1.5 py-0.5 text-emerald-200/80">
                rsvp: {r.rsvp_status}
              </span>
            )}
            {showAttended && r.attended_at && (
              <span className="rounded bg-emerald-800/60 px-1.5 py-0.5 text-emerald-50">
                attended {fmt(r.attended_at)}
              </span>
            )}
            {r.fee_cents != null && r.fee_cents > 0 && (
              <span className="rounded bg-amber-900/40 px-1.5 py-0.5 text-amber-100">paid</span>
            )}
            {r.fee_cents === 0 && (
              <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-emerald-200">free</span>
            )}
            {r.moderation_status && r.moderation_status !== "active" && (
              <span className="rounded bg-red-900/40 px-1.5 py-0.5 text-red-100">
                {r.moderation_status}
              </span>
            )}
          </div>
        </div>
        <Link
          to={r.href as any}
          className="flex-shrink-0 text-[11px] text-emerald-300 underline underline-offset-2"
        >
          open
        </Link>
      </div>
    </li>
  );

  if (q.isLoading)
    return (
      <div className="mt-4 py-6 text-center text-xs text-emerald-200/50">
        Loading sessions & clubs…
      </div>
    );
  if (q.isError)
    return (
      <div className="mt-4 rounded border border-red-900/40 bg-red-950/30 p-3 text-xs text-red-200">
        Could not load: {(q.error as any)?.message}
      </div>
    );

  const d = q.data!;
  const isEmpty = !d.upcoming.length && !d.recent.length && !d.hosted.length && !d.clubs.length;

  return (
    <div className="mt-4 space-y-4">
      {isEmpty && (
        <div className="rounded border border-emerald-900/40 bg-emerald-950/30 p-4 text-center text-xs text-emerald-200/60">
          No session or club records are available for this player yet.
        </div>
      )}

      {d.upcoming.length > 0 && (
        <section>
          <div className="mb-1 text-[11px] font-semibold uppercase text-emerald-200/60">
            Upcoming sessions ({d.upcoming.length})
          </div>
          <ul className="space-y-1.5">
            {d.upcoming.map((r: any) => (
              <Row key={r.session_id} r={r} />
            ))}
          </ul>
        </section>
      )}

      {d.recent.length > 0 && (
        <section>
          <div className="mb-1 text-[11px] font-semibold uppercase text-emerald-200/60">
            Recent sessions ({d.recent.length})
          </div>
          <ul className="space-y-1.5">
            {d.recent.map((r: any) => (
              <Row key={r.session_id} r={r} showAttended />
            ))}
          </ul>
        </section>
      )}

      {d.hosted.length > 0 && (
        <section>
          <div className="mb-1 text-[11px] font-semibold uppercase text-emerald-200/60">
            Hosted ({d.hosted.length})
          </div>
          <ul className="space-y-1.5">
            {d.hosted.map((s: any) => (
              <li
                key={s.session_id}
                className="flex items-center justify-between rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate text-emerald-50">{s.title ?? "Session"}</div>
                  <div className="text-[10px] text-emerald-200/60">
                    {fmt(s.start_at)} {s.city ? `· ${s.city}` : ""}
                  </div>
                </div>
                <Link
                  to={s.href as any}
                  className="text-[11px] text-emerald-300 underline underline-offset-2"
                >
                  open
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.clubs.length > 0 && (
        <section>
          <div className="mb-1 text-[11px] font-semibold uppercase text-emerald-200/60">
            Clubs ({d.clubs.length})
          </div>
          <ul className="space-y-1.5">
            {d.clubs.map((c: any) => (
              <li
                key={c.club_id}
                className="flex items-center justify-between rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate text-emerald-50">{c.name}</div>
                  <div className="text-[10px] text-emerald-200/60">
                    {c.role ?? "member"} · joined {fmt(c.joined_at)}
                    {c.city ? ` · ${c.city}` : ""}
                  </div>
                </div>
                <Link
                  to={c.href as any}
                  className="text-[11px] text-emerald-300 underline underline-offset-2"
                >
                  open
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Guide
        title="Data sources"
        rows={[
          { k: "Sessions", v: "session_participants + sessions (host_id for hosted)" },
          { k: "Attendance", v: "session_participants.attended_at (blank ≠ no-show)" },
          { k: "Free/paid", v: "sessions.fee_cents" },
          { k: "Clubs", v: "club_members joined to clubs" },
          { k: "Note", v: "Missing check-in is not a no-show." },
        ]}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// PAYMENTS & ORDERS
// -----------------------------------------------------------------------------
export function PccPaymentsTab({ userId }: { userId: string }) {
  const fn = useServerFn(getPlayerPaymentsAndOrders);
  const q = useQuery({
    queryKey: ["pcc-payments", userId],
    queryFn: () => fn({ data: { userId } }),
    retry: false,
  });

  if (q.isLoading)
    return (
      <div className="mt-4 py-6 text-center text-xs text-emerald-200/50">
        Loading financial records…
      </div>
    );
  if (q.isError) {
    const msg = (q.error as any)?.message ?? "";
    const denied = /forbidden|not authorized|permission/i.test(msg);
    return (
      <div className="mt-4 rounded border border-amber-900/50 bg-amber-950/30 p-4 text-xs text-amber-100">
        {denied
          ? "You don’t have permission to view this player’s financial records. Requires admin, moderator, or store_manager role."
          : `Could not load: ${msg}`}
      </div>
    );
  }

  const { payments = [], orders = [] } = q.data ?? {};

  return (
    <div className="mt-4 space-y-4">
      <section>
        <div className="mb-1 flex items-center justify-between">
          <div className="text-[11px] font-semibold uppercase text-emerald-200/60">
            Participant payments ({payments.length})
          </div>
          <Link
            to={"/admin/payments" as any}
            className="text-[11px] text-emerald-300 underline underline-offset-2"
          >
            Payments console →
          </Link>
        </div>
        {payments.length === 0 ? (
          <div className="rounded border border-emerald-900/40 bg-emerald-950/30 p-3 text-center text-xs text-emerald-200/50">
            No participant payments on file.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {payments.map((p: any) => (
              <li
                key={p.id}
                className="rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-emerald-50">
                      {money(p.amount_cents)}{" "}
                      <span className="text-[10px] uppercase text-emerald-200/60">
                        · {p.method ?? "—"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-emerald-200/60">
                      {fmt(p.created_at)} · session{" "}
                      <span className="font-mono">{p.session_id?.slice(0, 8)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                      <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-emerald-100">
                        {p.status}
                      </span>
                      {p.refunded_at && (
                        <span className="rounded bg-amber-900/40 px-1.5 py-0.5 text-amber-100">
                          refunded {money(p.refund_amount_cents)}
                        </span>
                      )}
                      {p.rejection_reason && (
                        <span className="truncate rounded bg-red-900/30 px-1.5 py-0.5 text-red-100">
                          reason: {String(p.rejection_reason).slice(0, 80)}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    to={p.href as any}
                    className="flex-shrink-0 text-[11px] text-emerald-300 underline underline-offset-2"
                  >
                    open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between">
          <div className="text-[11px] font-semibold uppercase text-emerald-200/60">
            Store orders ({orders.length})
          </div>
          <Link
            to={"/admin/orders" as any}
            className="text-[11px] text-emerald-300 underline underline-offset-2"
          >
            Orders console →
          </Link>
        </div>
        {orders.length === 0 ? (
          <div className="rounded border border-emerald-900/40 bg-emerald-950/30 p-3 text-center text-xs text-emerald-200/50">
            No store orders on file.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {orders.map((o: any) => (
              <li
                key={o.id}
                className="rounded-md border border-emerald-900/30 bg-emerald-950/20 px-3 py-2 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-emerald-50">
                      {money(o.total_cents, o.currency ?? "MYR")}
                    </div>
                    <div className="mt-0.5 text-[10px] text-emerald-200/60">
                      {fmt(o.created_at)} {o.tracking_number ? `· ${o.tracking_number}` : ""}
                    </div>
                    <div className="mt-1">
                      <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-[10px] text-emerald-100">
                        {o.status}
                      </span>
                    </div>
                  </div>
                  <Link
                    to={o.href as any}
                    className="flex-shrink-0 text-[11px] text-emerald-300 underline underline-offset-2"
                  >
                    open
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Guide
        title="Payments & Orders"
        rows={[
          { k: "Sources", v: "participant_payments, orders" },
          { k: "Who can view", v: "admin, moderator, store_manager" },
          { k: "Statuses", v: "pending → approved | rejected | refund_requested → refunded" },
          { k: "Never shown", v: "card numbers, bank fields, receipt URLs, provider payloads" },
          { k: "Next", v: "Use the linked console for approve/refund actions (audited)." },
        ]}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// SUPPORT — reuse-first thread opener wrapper. Uses existing SupportChat.
// -----------------------------------------------------------------------------
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SupportChat } from "@/components/support/SupportChat";
import {
  getPlayerSupportThread,
  openSupportThreadForUser,
} from "@/lib/admin-player-command.functions";

export function PccSupportTab({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const getFn = useServerFn(getPlayerSupportThread);
  const openFn = useServerFn(openSupportThreadForUser);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["pcc-support-thread", userId],
    queryFn: () => getFn({ data: { userId } }),
  });

  const openMut = useMutation({
    mutationFn: () => openFn({ data: { userId } }),
    onSuccess: () => {
      setErrMsg(null);
      qc.invalidateQueries({ queryKey: ["pcc-support-thread", userId] });
    },
    onError: (e: any) => setErrMsg(e?.message ?? "Could not open support thread."),
  });

  const thread = q.data?.thread ?? null;

  return (
    <div className="mt-4 rounded-md border border-emerald-900/40 bg-emerald-950/20">
      <div className="border-b border-emerald-900/40 px-3 py-2 text-[11px] text-emerald-200/60">
        Support uses the canonical <code>support_threads</code> model. Opening a thread here never
        messages the player — a notification is only sent when you post a real reply below.
      </div>

      <div className="p-2">
        {q.isLoading ? (
          <div className="py-6 text-center text-xs text-emerald-200/50">
            Loading support thread…
          </div>
        ) : thread ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-[10px] text-emerald-200/60">
              <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-emerald-100">
                {thread.status ?? "open"}
              </span>
              {thread.admin_unread_count > 0 && (
                <span className="rounded bg-amber-900/50 px-1.5 py-0.5 text-amber-100">
                  {thread.admin_unread_count} unread
                </span>
              )}
              {thread.last_message_at && <span>last reply {fmt(thread.last_message_at)}</span>}
              {thread.resolved_at && <span>resolved {fmt(thread.resolved_at)}</span>}
            </div>
            <SupportChat asRole="admin" threadId={thread.id} />
          </>
        ) : (
          <div className="space-y-3 p-3 text-center">
            <div className="text-xs text-emerald-200/70">No support conversation yet.</div>
            <Button size="sm" disabled={openMut.isPending} onClick={() => openMut.mutate()}>
              {openMut.isPending ? "Opening…" : "Open support conversation"}
            </Button>
            <div className="text-[10px] text-emerald-200/50">
              Creates an empty thread (audited). The player is not notified until you send a
              message.
            </div>
            {errMsg && (
              <div className="rounded border border-red-900/40 bg-red-950/30 p-2 text-[11px] text-red-200">
                {errMsg}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-emerald-900/40 px-3 py-2 text-right">
        <Link
          to={"/admin/support" as any}
          className="text-xs text-emerald-300 underline underline-offset-2"
        >
          Open full support inbox →
        </Link>
      </div>

      <div className="mx-3 mb-3 rounded-md border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-100/80">
        <strong>Account lifecycle:</strong> Auth identity deletion may cascade the profile record
        and bypass grace-period, financial retention, dispute and audit workflows. Use the
        account-lifecycle workflow; do not directly remove the auth identity from staff tools.
      </div>

      <Guide
        title="Support"
        rows={[
          { k: "Source", v: "support_threads / support_messages (unique per user)" },
          { k: "Who can open", v: "admin, moderator" },
          { k: "Reuse", v: "Existing thread returned if one exists (no duplicate)." },
          { k: "Notifies player?", v: "Only when a real reply is posted." },
          { k: "Audit", v: "admin_audit_log action = support_thread_created / _reused" },
        ]}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// JOURNEY (021 T036) — every source merged into one timeline, paged by cursor.
// Six states: loading / empty / error / restricted (some sources failed) / success / offline.
// -----------------------------------------------------------------------------
const JOURNEY_SOURCE_LABEL: Record<string, string> = {
  profile: "Profile",
  onboarding: "Onboarding",
  session_participant: "Session",
  session_host: "Hosting",
  participant_payment: "Payment",
  order: "Order",
  club_member: "Club",
  club_membership: "Membership",
  support_thread: "Support",
  report: "Report",
  suspension: "Suspension",
  membership_event: "Billing",
  analytics_page: "Page view",
};

/** Only surfaces whose route is known. Anything else renders the reference as text, never a dead link. */
function journeyHref(event: { source: string; ref_table: string; ref_id: string }): string | null {
  if (event.source === "order") return "/admin/orders";
  if (event.source === "support_thread") return "/admin/support";
  if (event.source === "report") return "/admin/reports";
  if (event.source === "profile" || event.source === "onboarding") return "/admin/users";
  return null;
}

export function PccJourneyTab({ userId }: { userId: string }) {
  const fn = useServerFn(listUserJourney);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  const q = useInfiniteQuery({
    queryKey: ["pcc-journey", userId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      fn({ data: { userId, cursor: pageParam ?? undefined, limit: 25 } }),
    getNextPageParam: (last: any) => last?.nextCursor ?? null,
    enabled: !offline,
  });

  const events = (q.data?.pages ?? []).flatMap((p: any) => p?.events ?? []);
  const partial: string[] = Array.from(
    new Set((q.data?.pages ?? []).flatMap((p: any) => p?.partial ?? [])),
  );
  const chips = Array.from(new Set(events.map((e: any) => e.source)));

  return (
    <div className="mt-4">
      {offline ? (
        <div className="rounded border border-border bg-card p-4 text-center text-xs text-muted-foreground">
          You are offline. The journey needs a live connection — reconnect and try again.
        </div>
      ) : q.isLoading ? (
        <div className="py-6 text-center text-xs text-emerald-200/50">Loading journey…</div>
      ) : q.isError ? (
        <div className="rounded border border-red-900/40 bg-red-950/30 p-3 text-xs text-red-200">
          Could not load the journey: {(q.error as any)?.message ?? "unknown error"}
        </div>
      ) : !events.length ? (
        <div className="rounded border border-emerald-900/40 bg-emerald-950/30 p-4 text-center text-xs text-emerald-200/60">
          No journey events recorded for this player yet.
        </div>
      ) : (
        <>
          {partial.length > 0 && (
            <div
              data-journey-state="restricted"
              className="mb-2 rounded border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-100/80"
            >
              Some sources could not be read: {partial.map((s) => JOURNEY_SOURCE_LABEL[s] ?? s).join(", ")}.
              The events below are real; this list may be incomplete.
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-1" data-journey-chips>
            {chips.map((s: string) => (
              <span
                key={s}
                className="rounded-full border border-border bg-card px-2 py-0.5 text-[10px] text-muted-foreground"
              >
                {JOURNEY_SOURCE_LABEL[s] ?? s}
              </span>
            ))}
          </div>
          <ol className="space-y-1.5" data-journey-state="ok">
            {events.map((e: any) => {
              const href = journeyHref(e);
              return (
                <li
                  key={`${e.source}:${e.id}`}
                  className="flex flex-col gap-0.5 rounded border border-border bg-card px-2 py-1.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0 truncate text-foreground">{e.label}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[10px] text-muted-foreground">
                    <span className="rounded bg-emerald-950/40 px-1.5 py-0.5">
                      {JOURNEY_SOURCE_LABEL[e.source] ?? e.source}
                    </span>
                    <span>{e.occurred_at ? fmt(e.occurred_at) : "time unknown"}</span>
                    {href ? (
                      <Link to={href as any} className="text-emerald-300/80 underline">
                        Open
                      </Link>
                    ) : (
                      <span className="text-muted-foreground/60">{e.ref_table}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          {q.hasNextPage && (
            <button
              type="button"
              onClick={() => q.fetchNextPage()}
              disabled={q.isFetchingNextPage}
              className="mt-3 inline-flex min-h-[44px] items-center rounded border border-border px-3 text-xs text-emerald-300/80 hover:bg-emerald-900/30 disabled:opacity-50"
            >
              {q.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
