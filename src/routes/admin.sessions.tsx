import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdminSession } from "@/lib/admin-guard";
import { getStaffSessionDetail, previewCancelStaffSession, cancelStaffSession } from "@/lib/staff-surfaces.functions";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";

const filters = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["scheduled", "completed", "cancelled"]).optional(),
  city: z.string().trim().max(100).optional(),
  from: z.string().datetime().optional(), to: z.string().datetime().optional(),
  limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).default(0),
}).refine((value) => !value.from || !value.to || value.from <= value.to, "The end date must follow the start date.");

export const listAdminSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof filters>) => filters.parse(input))
  .handler(async ({ context, data }) => {
    const { assertAdmin } = await import("@/lib/require-admin.server");
    await assertAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin.from("sessions")
      .select("id,title,status,city,start_at,end_at,capacity,fee_cents,currency", { count: "exact" })
      .order("start_at", { ascending: false }).order("id", { ascending: true })
      .range(data.offset, data.offset + data.limit - 1);
    if (data.search) query = query.ilike("title", `%${data.search}%`);
    if (data.status) query = query.eq("status", data.status);
    if (data.city) query = query.ilike("city", `%${data.city}%`);
    if (data.from) query = query.gte("start_at", data.from);
    if (data.to) query = query.lte("start_at", data.to);
    const { data: rows, error, count } = await query;
    if (error || count === null) throw new Error("Session list unavailable. Please retry.");
    return { rows: rows ?? [], total: count, limit: data.limit, offset: data.offset };
  });

export const Route = createFileRoute("/admin/sessions")({
  beforeLoad: ({ location }) => requireAdminSession("admin-sessions", location.pathname),
  head: () => ({ meta: [{ title: "Sessions · ILWIR SPORTS Admin" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminSessionsPage,
});

const fieldClass = "min-h-11 rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-pearl";
const buttonClass = "min-h-11 rounded-lg border border-white/20 px-4 py-2 text-sm disabled:opacity-40";

export function AdminSessionsPage() {
  const list = useServerFn(listAdminSessions);
  const detail = useServerFn(getStaffSessionDetail);
  const previewCancellation = useServerFn(previewCancelStaffSession);
  const cancel = useServerFn(cancelStaffSession);
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | "scheduled" | "completed" | "cancelled">("");
  const [city, setCity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewCancelStaffSession>> | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const invalidDates = !!from && !!to && from > to;
  const data = { search: search || undefined, status: status || undefined, city: city || undefined,
    from: from ? `${from}T00:00:00.000Z` : undefined, to: to ? `${to}T23:59:59.999Z` : undefined, limit: 25, offset };
  const query = useQuery({ queryKey: ["admin-sessions", data], queryFn: () => list({ data }), enabled: !invalidDates });
  const roster = useQuery({ queryKey: ["admin-session-roster", selected], queryFn: () => detail({ data: { sessionId: selected! } }), enabled: selected !== null });

  const resetAction = () => { setReason(""); setPreview(null); setActionError(""); };
  async function previewCancel() {
    if (!selected || reason.trim().length < 8 || actionBusy) return;
    setActionBusy(true); setActionError("");
    try { setPreview(await previewCancellation({ data: { sessionId: selected } })); }
    catch { setActionError("Could not preview this cancellation. Retry before confirming."); }
    finally { setActionBusy(false); }
  }
  async function confirmCancel() {
    if (!selected || !preview || preview.sessionId !== selected || reason.trim().length < 8 || actionBusy) return;
    setActionBusy(true); setActionError("");
    try {
      await cancel({ data: { sessionId: selected, reason: reason.trim() } });
      setNotice("Session cancelled."); setPreview(null);
      await Promise.all([client.invalidateQueries({ queryKey: ["admin-sessions"] }), client.invalidateQueries({ queryKey: ["admin-session-roster", selected] })]);
    } catch { setActionError("Cancellation was not confirmed. Refresh the session before retrying."); setPreview(null); }
    finally { setActionBusy(false); }
  }

  return <main className="mx-auto max-w-6xl space-y-5 p-4 text-pearl">
    <div><h1 className="font-display text-2xl font-bold">Sessions</h1><p className="text-sm text-mist">Find a session, inspect its roster, or preview a cancellation.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="grid gap-1 text-sm">Search sessions<input className={fieldClass} value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></label>
      <label className="grid gap-1 text-sm">Session status<select className={fieldClass} value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setOffset(0); }}><option value="">All statuses</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
      <label className="grid gap-1 text-sm">City<input className={fieldClass} value={city} onChange={(event) => { setCity(event.target.value); setOffset(0); }} /></label>
      <label className="grid gap-1 text-sm">Starts from<input className={fieldClass} type="date" value={from} onChange={(event) => { setFrom(event.target.value); setOffset(0); }} /></label>
      <label className="grid gap-1 text-sm">Starts through<input className={fieldClass} type="date" value={to} onChange={(event) => { setTo(event.target.value); setOffset(0); }} /></label>
    </div>
    {invalidDates ? <p role="alert">Choose an end date on or after the start date.</p> : query.isPending ? <p role="status">Loading sessions…</p> : query.isError ? <div role="alert"><p>Could not load sessions. Your access may have changed.</p><button className={buttonClass} onClick={() => query.refetch()}>Retry sessions</button></div> : query.data.rows.length === 0 ? <p>No sessions match these filters.</p> : <>
      <p className="text-sm text-mist">{query.data.total} matching sessions</p>
      <ul className="space-y-2">{query.data.rows.map((session) => <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-card p-4"><div><h2 className="font-semibold">{session.title}</h2><p className="text-sm text-mist">{session.city || "City not set"} · {new Date(session.start_at).toLocaleString()} · {session.status}</p></div><button className={buttonClass} aria-label={`Manage ${session.title}`} onClick={() => { resetAction(); setSelected(session.id); }}>Manage</button></li>)}</ul>
      <nav aria-label="Session pages" className="flex items-center gap-3"><button className={buttonClass} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</button><span className="text-sm">Page {Math.floor(offset / 25) + 1}</span><button className={buttonClass} disabled={offset + 25 >= query.data.total} onClick={() => setOffset(offset + 25)}>Next</button></nav>
    </>}
    {notice && <p role="status">{notice}</p>}
    <Sheet open={selected !== null} onOpenChange={(open) => { if (!open && !actionBusy) { setSelected(null); resetAction(); } }}>
      <SheetContent className="overflow-y-auto"><SheetTitle>Session roster and actions</SheetTitle><SheetDescription>Cancellation uses the existing staff permission check and audit path.</SheetDescription>
        {roster.isPending ? <p role="status">Loading roster…</p> : roster.isError || !roster.data ? <div role="alert"><p>Could not load this session, or access is no longer available.</p><button className={buttonClass} onClick={() => roster.refetch()}>Retry roster</button></div> : <div className="mt-5 space-y-4">
          <h2 className="text-lg font-semibold">{roster.data.session.title}</h2><p>{roster.data.joinerCount} joined</p>
          {roster.data.roster.length === 0 ? <p>No joined players.</p> : <ul>{roster.data.roster.map((player) => <li key={player.participantId} className="border-b border-white/10 py-2">{player.displayName} · {player.status}</li>)}</ul>}
          {roster.data.joinerCount > roster.data.roster.length && <p className="text-sm text-mist">Showing {roster.data.roster.length} of {roster.data.joinerCount} joined players.</p>}
          {roster.data.session.status !== "cancelled" && <>
            <label className="grid gap-1 text-sm">Cancellation reason<textarea className={fieldClass} minLength={8} maxLength={500} value={reason} onChange={(event) => { setReason(event.target.value); setPreview(null); }} /></label>
            <button className={buttonClass} disabled={reason.trim().length < 8 || actionBusy} onClick={previewCancel}>{actionBusy ? "Working…" : "Preview cancellation"}</button>
            {preview && <div className="rounded-lg border border-amber-400/30 p-3"><p>{preview.affectedCount} joined players affected; {preview.notificationCount} notification targets.</p><p className="text-sm">Confirm cancellation of {preview.title}?</p><button className={buttonClass} disabled={actionBusy} onClick={confirmCancel}>Confirm cancellation</button></div>}
          </>}
        </div>}
        {actionError && <p role="alert" className="mt-3">{actionError}</p>}
      </SheetContent>
    </Sheet>
  </main>;
}
