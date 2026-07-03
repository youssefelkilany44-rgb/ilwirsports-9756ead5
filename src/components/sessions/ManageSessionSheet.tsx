/**
 * ManageSessionSheet — premium host session management surface.
 *
 * Hosts can edit core fields, reschedule, change venue, post a player note,
 * lock or reopen joins, and cancel the session. Every action routes through
 * the central `session-manage` server fns which diff the change, post a
 * system card in chat, log to the change history, and notify joined
 * participants via the central dispatcher (cooldown + dedup respected).
 *
 * Designed to feel like Discord Events / Airbnb trip updates: calm, decisive,
 * never spammy. Cosmetic edits (description) stay silent.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Pencil,
  CalendarClock,
  MapPin,
  MessageSquareText,
  Lock,
  LockOpen,
  Trash2,
  Loader2,
  Save,
  History,
  Settings2,
  AlertTriangle,
} from "lucide-react";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  updateSessionFields,
  cancelSessionWithBroadcast,
  toggleSessionJoinLock,
  getSessionChangeHistory,
} from "@/lib/session-manage.functions";
import { SessionVenueField, type SessionVenueValue } from "@/components/sessions/SessionVenueField";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";

type SessionLite = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  end_at: string | null;
  venue_id?: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_city?: string | null;
  venue_type: string;
  lat?: number | null;
  lng?: number | null;
  sport_id?: string | null;
  sport_name?: string | null;
  sport_slug?: string | null;
  capacity: number;
  fee_cents: number;
  currency: string;
  min_skill: string | null;
  joins_locked?: boolean | null;
  status: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  session: SessionLite;
};

type EditorSection = "essentials" | "schedule";

type View =
  | "menu"
  | "editor"
  | "venue"
  | "note"
  | "history"
  | "cancel";

function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(local: string): string {
  return new Date(local).toISOString();
}

export function ManageSessionSheet({ open, onClose, session }: Props) {
  const [view, setView] = useState<View>("menu");
  const [editorFocus, setEditorFocus] = useState<EditorSection>("essentials");

  useEffect(() => {
    if (open) setView("menu");
  }, [open]);

  const openEditor = (focus: EditorSection) => {
    setEditorFocus(focus);
    setView("editor");
  };

  return (
    <PremiumSheet
      open={open}
      onClose={onClose}
      tone={view === "cancel" ? "gold" : "emerald"}
      eyebrow={
        <>
          <Settings2 className="h-3 w-3" />
          Manage session
        </>
      }
      title={
        view === "menu"
          ? session.title
          : view === "editor"
            ? "Session command editor"
            : view === "venue"
              ? "Update venue"
              : view === "note"
                ? "Player note"
                : view === "history"
                  ? "Change history"
                  : "Cancel session"
      }
    >
      {view === "menu" && (
        <MenuView
          session={session}
          setView={setView}
          openEditor={openEditor}
          onClose={onClose}
        />
      )}
      {view === "editor" && (
        <UnifiedEditorView
          session={session}
          initialSection={editorFocus}
          onDone={onClose}
          onBack={() => setView("menu")}
        />
      )}
      {view === "venue" && (
        <VenueView
          session={session}
          onDone={onClose}
          onBack={() => setView("menu")}
        />
      )}
      {view === "note" && (
        <NoteView
          session={session}
          onDone={onClose}
          onBack={() => setView("menu")}
        />
      )}
      {view === "history" && (
        <HistoryView session={session} onBack={() => setView("menu")} />
      )}
      {view === "cancel" && (
        <CancelView
          session={session}
          onDone={onClose}
          onBack={() => setView("menu")}
        />
      )}
    </PremiumSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Menu                                                                       */
/* -------------------------------------------------------------------------- */

function MenuView({
  session,
  setView,
  openEditor,
  onClose: _onClose,
}: {
  session: SessionLite;
  setView: (v: View) => void;
  openEditor: (focus: EditorSection) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toggleLock = useServerFn(toggleSessionJoinLock);
  const locked = !!session.joins_locked;

  const lockMut = useMutation({
    mutationFn: () =>
      toggleLock({ data: { session_id: session.id, locked: !locked } }),
    onMutate: () => {
      const next = !locked;
      // Optimistic flip across any cached shape of the session detail.
      qc.setQueriesData({ queryKey: ["session", session.id] }, (old: any) => {
        if (!old) return old;
        if (typeof old === "object" && "joins_locked" in old) {
          return { ...old, joins_locked: next };
        }
        if (old?.session && typeof old.session === "object") {
          return { ...old, session: { ...old.session, joins_locked: next } };
        }
        return old;
      });
      return { prev: locked };
    },
    onSuccess: async () => {
      toast.success(locked ? "Joins reopened" : "Joins locked");
      // Await refetch so the sheet reflects server-confirmed state and the
      // host can immediately flip it back without closing/refreshing.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["session", session.id] }),
        qc.invalidateQueries({ queryKey: ["session-change-history", session.id] }),
        qc.invalidateQueries({ queryKey: ["sessions"] }),
      ]);
      // Intentionally do NOT call onClose() — closing prematurely hid the
      // updated lock state behind a stale prop on re-open.
    },
    onError: (e: any, _v, ctx: any) => {
      // Roll back optimistic flip.
      qc.setQueriesData({ queryKey: ["session", session.id] }, (old: any) => {
        if (!old) return old;
        if (typeof old === "object" && "joins_locked" in old) {
          return { ...old, joins_locked: ctx?.prev ?? locked };
        }
        if (old?.session) {
          return { ...old, session: { ...old.session, joins_locked: ctx?.prev ?? locked } };
        }
        return old;
      });
      toast.error(e?.message ?? "Couldn't update joins");
    },
  });

  const items: Array<{
    icon: any;
    label: string;
    hint: string;
    onClick: () => void;
    tone?: "default" | "gold" | "danger";
  }> = [
    {
      icon: Pencil,
      label: "Edit session",
      hint: "Title, description, capacity, fee, level",
      onClick: () => openEditor("essentials"),
    },
    {
      icon: CalendarClock,
      label: "Reschedule",
      hint: "Move kickoff or end time",
      onClick: () => openEditor("schedule"),
    },
    {
      icon: MapPin,
      label: "Update venue",
      hint: "Name, address, indoor/outdoor",
      onClick: () => setView("venue"),
    },
    {
      icon: MessageSquareText,
      label: "Post player note",
      hint: "Calm broadcast to the squad",
      onClick: () => setView("note"),
    },
    {
      icon: locked ? LockOpen : Lock,
      label: locked ? "Reopen joins" : "Lock joins",
      hint: locked
        ? "Open new spots for the squad"
        : "Close the squad after lineup is set",
      onClick: () => lockMut.mutate(),
    },
    {
      icon: History,
      label: "Change history",
      hint: "Recent updates by host",
      onClick: () => setView("history"),
    },
    {
      icon: Trash2,
      label: "Cancel session",
      hint: "Notify squad immediately",
      onClick: () => setView("cancel"),
      tone: "danger",
    },
  ];

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const Icon = item.icon;
        const danger = item.tone === "danger";
        return (
          <li key={item.label}>
            <button
              type="button"
              onClick={item.onClick}
              disabled={lockMut.isPending && item.label.includes("joins")}
              className={`group flex w-full items-center gap-3 rounded-2xl border bg-card/60 p-3 text-left transition active:scale-[0.99] ${
                danger
                  ? "border-destructive/30 hover:border-destructive/60"
                  : "border-border hover:border-emerald-core/60"
              }`}
            >
              <div
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                  danger
                    ? "bg-destructive/15 text-destructive"
                    : "bg-emerald-core/15 text-emerald-glow"
                }`}
              >
                {lockMut.isPending && item.label.includes("joins") ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`font-display text-sm font-bold ${
                    danger ? "text-destructive" : "text-pearl"
                  }`}
                >
                  {item.label}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-mist">
                  {item.hint}
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* Edit core fields                                                           */
/* -------------------------------------------------------------------------- */

function EditView({
  session,
  onBack,
  onDone,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const update = useServerFn(updateSessionFields);
  const [title, setTitle] = useState(session.title);
  const [description, setDescription] = useState(session.description ?? "");
  const [capacity, setCapacity] = useState(String(session.capacity));
  const [fee, setFee] = useState(String((session.fee_cents / 100).toFixed(2)));
  const [minSkill, setMinSkill] = useState(session.min_skill ?? "");

  const dirty =
    title.trim() !== session.title ||
    (description.trim() || null) !== (session.description ?? null) ||
    parseInt(capacity, 10) !== session.capacity ||
    Math.round(parseFloat(fee || "0") * 100) !== session.fee_cents ||
    (minSkill || null) !== (session.min_skill ?? null);
  const guard = useDirtyGuard({ dirty });

  const mut = useMutation({
    mutationFn: () => {
      const patch: any = {};
      if (title.trim() !== session.title) patch.title = title.trim();
      if ((description.trim() || null) !== (session.description ?? null))
        patch.description = description.trim() || null;
      const capNum = parseInt(capacity, 10);
      if (Number.isFinite(capNum) && capNum !== session.capacity)
        patch.capacity = capNum;
      const feeNum = Math.round(parseFloat(fee || "0") * 100);
      if (Number.isFinite(feeNum) && feeNum !== session.fee_cents)
        patch.fee_cents = feeNum;
      const skill = minSkill || null;
      if (skill !== (session.min_skill ?? null)) patch.min_skill = skill;
      if (!Object.keys(patch).length) {
        throw new Error("Nothing changed");
      }
      return update({ data: { session_id: session.id, patch } });
    },
    onSuccess: (res: any) => {
      toast.success(
        res?.priority === "high"
          ? "Squad notified instantly"
          : res?.priority === "medium"
            ? "Update sent to squad"
            : "Saved",
      );
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't save"),
  });

  return (
    <div className="space-y-3">
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Description" hint="Cosmetic edits won't notify the squad.">
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Capacity">
          <Input
            type="number"
            min={2}
            max={200}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </Field>
        <Field label={`Fee (${session.currency})`}>
          <Input
            type="number"
            min={0}
            step="0.50"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Minimum skill">
        <select
          value={minSkill}
          onChange={(e) => setMinSkill(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-pearl"
        >
          <option value="">Any level</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
          <option value="pro">Pro</option>
        </select>
      </Field>
      {dirty && (
        <p className="text-[11px] text-gold">Unsaved changes</p>
      )}
      <Actions onBack={() => guard(onBack)} onSave={() => mut.mutate()} saving={mut.isPending} saveDisabled={!dirty} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Reschedule                                                                 */
/* -------------------------------------------------------------------------- */

function RescheduleView({
  session,
  onBack,
  onDone,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const update = useServerFn(updateSessionFields);
  const [start, setStart] = useState(isoToLocalInput(session.start_at));
  const [end, setEnd] = useState(isoToLocalInput(session.end_at));

  const startIso = start ? localInputToIso(start) : null;
  const endIso = end ? localInputToIso(end) : null;
  const dirty =
    (startIso ?? null) !== (session.start_at ?? null) ||
    (endIso ?? null) !== (session.end_at ?? null);
  const guard = useDirtyGuard({ dirty });

  const mut = useMutation({
    mutationFn: () => {
      const patch: any = {};
      if (start) {
        const iso = localInputToIso(start);
        if (iso !== session.start_at) patch.start_at = iso;
      }
      const endIso = end ? localInputToIso(end) : null;
      if ((endIso ?? null) !== (session.end_at ?? null)) patch.end_at = endIso;
      if (!Object.keys(patch).length) throw new Error("Nothing changed");
      return update({ data: { session_id: session.id, patch } });
    },
    onSuccess: () => {
      toast.success("Squad notified of new time");
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't reschedule"),
  });

  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
        Players keep their spots. They'll get a push + chat update.
      </p>
      <Field label="Kickoff">
        <Input
          type="datetime-local"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </Field>
      <Field label="End time (optional)">
        <Input
          type="datetime-local"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </Field>
      {dirty && (
        <p className="text-[11px] text-gold">Unsaved changes</p>
      )}
      <Actions
        onBack={() => guard(onBack)}
        onSave={() => mut.mutate()}
        saving={mut.isPending}
        saveLabel="Reschedule"
        saveDisabled={!dirty}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Venue                                                                      */
/* -------------------------------------------------------------------------- */

function VenueView({
  session,
  onBack,
  onDone,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const update = useServerFn(updateSessionFields);
  const [venue, setVenue] = useState<SessionVenueValue>({
    venue_id: session.venue_id ?? null,
    venue_name: session.venue_name ?? "",
    venue_address: session.venue_address ?? "",
    venue_city: session.venue_city ?? null,
    lat: session.lat ?? null,
    lng: session.lng ?? null,
    venue_type: (session.venue_type as "indoor" | "outdoor") ?? "outdoor",
  });
  const [validity, setValidity] = useState<{ valid: boolean; ready: boolean; error: string | null; issues: string[] }>(
    { valid: true, ready: false, error: null, issues: [] },
  );
  const [attemptedSave, setAttemptedSave] = useState(false);

  const dirty =
    (venue.venue_id ?? null) !== (session.venue_id ?? null) ||
    (venue.venue_name.trim() || null) !== (session.venue_name ?? null) ||
    (venue.venue_address.trim() || null) !== (session.venue_address ?? null) ||
    (venue.venue_city ?? null) !== (session.venue_city ?? null) ||
    (venue.lat ?? null) !== (session.lat ?? null) ||
    (venue.lng ?? null) !== (session.lng ?? null) ||
    venue.venue_type !== session.venue_type;
  const guard = useDirtyGuard({ dirty });

  const mut = useMutation({
    mutationFn: () => {
      const patch: any = {};
      if ((venue.venue_id ?? null) !== (session.venue_id ?? null))
        patch.venue_id = venue.venue_id;
      if ((venue.venue_name.trim() || null) !== (session.venue_name ?? null))
        patch.venue_name = venue.venue_name.trim() || null;
      if ((venue.venue_address.trim() || null) !== (session.venue_address ?? null))
        patch.venue_address = venue.venue_address.trim() || null;
      if ((venue.venue_city ?? null) !== (session.venue_city ?? null))
        patch.venue_city = venue.venue_city;
      if ((venue.lat ?? null) !== (session.lat ?? null)) patch.lat = venue.lat;
      if ((venue.lng ?? null) !== (session.lng ?? null)) patch.lng = venue.lng;
      if (venue.venue_type !== session.venue_type) patch.venue_type = venue.venue_type;
      if (!Object.keys(patch).length) throw new Error("Nothing changed");
      return update({ data: { session_id: session.id, patch } });
    },
    onSuccess: () => {
      toast.success("Venue updated — squad notified");
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't save"),
  });

  const saveDisabled = !dirty || !validity.valid || !validity.ready || mut.isPending;

  return (
    <div
      className="space-y-4 pb-[env(safe-area-inset-bottom,0px)]"
      style={{ maxHeight: "calc(100dvh - 8rem)", overflowY: "auto" }}
    >
      <p className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
        Search an address, pick a nearby venue, or drop a pin on the map.
        Players see the new venue + map instantly — no refresh needed.
      </p>
      <SessionVenueField
        value={venue}
        onChange={setVenue}
        sportId={session.sport_id ?? null}
        sportSlug={session.sport_slug ?? null}
        sportLabel={session.sport_name ?? null}
        onValidityChange={setValidity}
        showError={attemptedSave}
      />
      {!validity.ready && (
        <p className="text-[11px] text-mist/70">Map initialising — hang tight…</p>
      )}
      {dirty && (
        <p className="text-[11px] text-gold">Unsaved changes</p>
      )}
      <Actions
        onBack={() => guard(onBack)}
        onSave={() => {
          setAttemptedSave(true);
          if (!validity.valid) {
            toast.error(validity.error ?? "Venue is incomplete");
            return;
          }
          if (!validity.ready) {
            toast.message("Map still loading — try again in a sec");
            return;
          }
          mut.mutate();
        }}
        saving={mut.isPending}
        saveLabel="Save changes"
        saveDisabled={saveDisabled}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Player note                                                                */
/* -------------------------------------------------------------------------- */

function NoteView({
  session,
  onBack,
  onDone,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const update = useServerFn(updateSessionFields);
  const [note, setNote] = useState("");

  const mut = useMutation({
    mutationFn: () => {
      if (!note.trim()) throw new Error("Write a quick note for the squad");
      return update({
        data: {
          session_id: session.id,
          patch: { title: session.title },
          player_note: note.trim(),
        },
      });
    },
    onSuccess: () => {
      toast.success("Note sent to squad");
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't send"),
  });

  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
        Posts as a centered system card inside session chat and pings joined
        players (cooldown respected).
      </p>
      <Field label="Note">
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          placeholder="Bring black jerseys — we go full pace tonight."
        />
      </Field>
      <Actions
        onBack={onBack}
        onSave={() => mut.mutate()}
        saving={mut.isPending}
        saveLabel="Send"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Change history                                                             */
/* -------------------------------------------------------------------------- */

function HistoryView({
  session,
  onBack,
}: {
  session: SessionLite;
  onBack: () => void;
}) {
  const fn = useServerFn(getSessionChangeHistory);
  const { data, isLoading } = useQuery({
    queryKey: ["session-change-history", session.id],
    queryFn: () => fn({ data: { session_id: session.id, limit: 20 } }),
    staleTime: 30_000,
  });

  return (
    <div className="space-y-3">
      {isLoading ? (
        <div className="flex h-24 items-center justify-center text-mist">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : !data?.entries.length ? (
        <p className="rounded-xl border border-border bg-card/50 p-4 text-center text-[12px] text-mist">
          No changes yet.
        </p>
      ) : (
        <ol className="space-y-2">
          {data.entries.map((e: any) => (
            <li
              key={e.id}
              className="rounded-xl border border-border bg-card/60 p-3"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    e.priority === "high"
                      ? "bg-destructive"
                      : e.priority === "medium"
                        ? "bg-gold"
                        : "bg-emerald-glow"
                  }`}
                />
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                  {e.priority}
                </p>
                <p className="ml-auto text-[10px] text-mist">
                  {new Date(e.created_at).toLocaleString(undefined, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <p className="mt-1 text-[13px] text-pearl">{e.summary}</p>
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        onClick={onBack}
        className="w-full rounded-xl border border-border bg-card py-2 text-sm font-semibold text-mist hover:text-pearl"
      >
        Back
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cancel                                                                     */
/* -------------------------------------------------------------------------- */

function CancelView({
  session,
  onBack,
  onDone,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const fn = useServerFn(cancelSessionWithBroadcast);
  const [reason, setReason] = useState<"host" | "weather" | "venue" | "other">(
    "host",
  );
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);

  const mut = useMutation({
    mutationFn: () =>
      fn({
        data: {
          session_id: session.id,
          reason,
          note: note.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Session cancelled — squad notified");
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't cancel"),
  });

  const reasons = useMemo(
    () => [
      { v: "host", l: "Host decision" },
      { v: "weather", l: "Weather" },
      { v: "venue", l: "Venue unavailable" },
      { v: "other", l: "Other" },
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-[12px] text-destructive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Players will be notified immediately. The session chat will be
          archived and joins frozen. This cannot be undone.
        </p>
      </div>
      <Field label="Reason">
        <div className="grid grid-cols-2 gap-2">
          {reasons.map((r) => (
            <button
              key={r.v}
              type="button"
              onClick={() => setReason(r.v as any)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                reason === r.v
                  ? "border-gold bg-gold/15 text-gold"
                  : "border-border bg-card/60 text-mist hover:text-pearl"
              }`}
            >
              {r.l}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Message to squad (optional)">
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Thank you brothers — we reschedule next week, in shaa Allah."
        />
      </Field>
      <label className="flex items-start gap-2 rounded-xl border border-border bg-card/60 p-3 text-[12px] text-mist">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
          className="mt-0.5"
        />
        <span>I understand this will cancel the session for everyone.</span>
      </label>
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-mist hover:text-pearl"
        >
          Back
        </button>
        <PremiumButton
          variant="gold"
          size="md"
          loading={mut.isPending}
          disabled={!confirm}
          onClick={() => mut.mutate()}
          className="flex-1"
        >
          <Trash2 className="h-4 w-4" />
          Cancel session
        </PremiumButton>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
        {label}
      </span>
      {children}
      {hint && <p className="mt-1 text-[10px] text-mist/80">{hint}</p>}
    </label>
  );
}

function Actions({
  onBack,
  onSave,
  saving,
  saveLabel = "Save changes",
  saveDisabled = false,
}: {
  onBack: () => void;
  onSave: () => void;
  saving: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
}) {
  return (
    <div className="flex gap-2 pt-1">
      <button
        type="button"
        onClick={onBack}
        className="flex-1 rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-mist hover:text-pearl"
      >
        Back
      </button>
      <PremiumButton
        variant="primary"
        size="md"
        loading={saving}
        disabled={saveDisabled}
        onClick={onSave}
        className="flex-1"
      >
        <Save className="h-4 w-4" />
        {saveLabel}
      </PremiumButton>
    </div>
  );
}
