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
import { imageContentType } from "@/lib/media-validation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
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
  Sliders,
  Users,
  ShieldCheck,
  Upload,
  Trash,
  QrCode,
} from "lucide-react";
import { PremiumSheet, PremiumButton } from "@/components/ui/ilwir";
import { TeamsLineupStep, type TeamsLineupDraft } from "@/components/lineup/TeamsLineupStep";
import { HostSeatPicker, hostSeatSlotOptions } from "@/components/lineup/HostSeatPicker";
import { formationsFor } from "@/lib/lineup/formations";
import { claimLineupSpot, getSessionLineup, getSessionPrivateLinks } from "@/lib/lineup/lineup.functions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  updateSessionFields,
  cancelSessionWithBroadcast,
  toggleSessionJoinLock,
  getSessionChangeHistory,
  sendSessionPlayerUpdate,
  updateSessionAccess,
  getSessionEditableExtras,
  getHostPostableClubs,
  updateSessionPaymentQr,
  updateSessionClub,
  getSessionDeleteEligibility,
  deleteSessionForever,
} from "@/lib/session-manage.functions";
import { updateSessionPrivacy, updateSessionSportSettings } from "@/lib/sessions.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import { invalidateSessionListCaches } from "@/lib/session-cache";
import { SportSettingsPanel } from "@/components/sessions/SportSettingsPanel";
import { SplitHalvesEditView } from "@/components/sessions/SplitHalvesEditView";
import { SPLIT_HALVES_RELEASE_ENABLED } from "@/lib/sessions/split-halves";
import { useFeatureFlag } from "@/lib/feature-flags";

import { SessionVenueField, type SessionVenueValue } from "@/components/sessions/SessionVenueField";
import { SessionLinkEditor } from "@/components/sessions/SessionLinkEditor";
import {
  applyPersistedVenueResult,
  snapshotVenueDraft,
  venueDraftFromSessionValue,
  type VenueDraftSnapshot,
} from "@/lib/venue-model";
import { useDirtyGuard } from "@/hooks/use-dirty-guard";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { friendlyError } from "@/lib/friendly-error";
import {
  logManageSession,
  installManageSessionHydrationProbe,
} from "@/lib/debug/manage-session-log";
import { useAuthReady } from "@/hooks/use-user-id";

import type { SessionLite } from "@/components/sessions/manage-session-types";
import { resolveVenueCity } from "@/lib/venue-display";
import {
  type SessionDraft,
  type SessionDraftSnapshot,
  snapshotFromSession,
  draftFromSnapshot,
  computeSessionDraftDiff,
  computeChangeImpact,
  applyPersistedSessionResult,
  localInputToIso,
} from "@/lib/session-editor-model";

type Props = {
  open: boolean;
  onClose: () => void;
  session: SessionLite;
  /**
   * Sub-view to land on when the sheet is opened from a specific problem —
   * e.g. the "players can't pay this session" banner, which should put the
   * host in front of the QR uploader rather than the root menu.
   */
  focusView?: View;
};

installManageSessionHydrationProbe("ManageSessionSheet");

type EditorSection = "essentials" | "schedule" | "communication";

type View = "menu" | "editor" | "venue" | "format" | "split-halves" | "access" | "history" | "cancel";

export function ManageSessionSheet({ open, onClose, session, focusView }: Props) {
  const { t } = useI18n();
  const [view, setView] = useState<View>("menu");
  const [editorFocus, setEditorFocus] = useState<EditorSection>("essentials");

  // An enabled lineup owns the booking capacity. The Essentials editor must
  // not offer a raw number the database will refuse, and while the lineup is
  // still unknown it fails closed. Same query key as FormatView, so the two
  // views share one fetch.
  const lineupSport = session.sport_name === "Football" || session.sport_name === "Futsal";
  const getLineup = useServerFn(getSessionLineup);
  const lineupQ = useQuery({
    queryKey: ["session-lineup", session.id],
    queryFn: () => getLineup({ data: { session_id: session.id } }),
    enabled: open && lineupSport,
    staleTime: 0,
  });
  const capacityManagedByLineup =
    lineupSport && (lineupQ.isPending || lineupQ.data?.lineup?.enabled === true);

  // A caller that opened the sheet to fix ONE thing overrides the remembered
  // sub-view below — landing on the root menu would make the host hunt for the
  // control the banner just told them to use.
  useEffect(() => {
    if (open && focusView) setView(focusView);
  }, [open, focusView]);

  // A session cancelled (here or on another device) while the cancel view is
  // open must leave that view: there is nothing to cancel. 24 Dec E2E.
  useEffect(() => {
    if (open && view === "cancel" && session.status === "cancelled") setView("menu");
  }, [open, view, session.status]);

  // Persist the last opened sub-view across open/close while the sheet
  // stays mounted. Reopening the sheet restores the same context (e.g.
  // Update venue) rather than snapping back to the root menu.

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
          {t("manage.sheet.eyebrow")}
        </>
      }
      title={
        view === "menu"
          ? session.title
          : view === "editor"
            ? t("manage.sheet.title.editor")
            : view === "venue"
              ? t("manage.sheet.title.venue")
              : view === "format"
                ? t("manage.sheet.title.format")
                : view === "split-halves"
                  ? t("manage.sheet.title.splitHalves")
                : view === "access"
                  ? t("manage.sheet.title.access")
                  : view === "history"
                    ? t("manage.sheet.title.history")
                    : t("manage.sheet.title.cancel")
      }
    >
      {/*
       * Shared "‹ Back to menu" affordance rendered ONCE at the sheet level
       * for every sub-view. Keeps the sheet mounted, preserves session
       * context (state lives here in ManageSessionSheet), and gives a
       * consistent, mobile-friendly tap target (44px min height) at 375px.
       * Only hidden on the root menu.
       */}
      {view !== "menu" && (
        <button
          type="button"
          onClick={() => setView("menu")}
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-border/70 bg-card/70 px-3 py-1 text-[13px] font-semibold text-pearl/90 transition-colors hover:border-emerald-core/50 hover:bg-emerald-core/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60 motion-safe:transition-transform motion-safe:active:scale-95"
          aria-label={t("manage.sheet.backAria")}
        >
          <span aria-hidden="true" className="text-base leading-none">
            ‹
          </span>
          {t("manage.sheet.back")}
        </button>
      )}
      {/*
       * Sub-view container with mobile-friendly slide/fade transitions.
       * `key={view}` remounts the animation wrapper on view change so the
       * enter keyframes replay. `motion-safe:` gates the animation so users
       * with `prefers-reduced-motion: reduce` get an instant swap with no
       * translate — respecting the OS accessibility setting.
       */}
      <div
        key={view}
        className="motion-safe:animate-fade-in motion-safe:[animation-duration:220ms] motion-reduce:animate-none"
      >
        {view === "menu" && (
          <MenuView session={session} setView={setView} openEditor={openEditor} onClose={onClose} />
        )}
        {view === "editor" && (
          <UnifiedEditorView
            session={session}
            initialSection={editorFocus}
            capacityManagedByLineup={capacityManagedByLineup}
            onDone={onClose}
            onBack={() => setView("menu")}
          />
        )}
        {view === "venue" && (
          <VenueView session={session} onDone={onClose} onBack={() => setView("menu")} />
        )}
        {view === "format" && <FormatView session={session} onBack={() => setView("menu")} />}
        {view === "split-halves" && (
          <SplitHalvesEditView sessionId={session.id} sportName={session.sport_name ?? null} onDone={onClose} />
        )}
        {view === "access" && (
          <AccessView
            session={session}
            onBack={() => setView("menu")}
            onOpenHistory={() => setView("history")}
          />
        )}
        {/* Player note now lives inside UnifiedEditorView → Communication section. */}

        {view === "history" && <HistoryView session={session} onBack={() => setView("menu")} />}
        {view === "cancel" && session.status !== "cancelled" && (
          <CancelView session={session} onDone={onClose} onBack={() => setView("menu")} />
        )}
      </div>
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
  const { user, isReady: authReady } = useAuthReady();
  const cachedSession = qc.getQueryData<any>(["session", session.id])?.session;
  const locked = Boolean((cachedSession?.joins_locked ?? session.joins_locked) === true);
  const lockCopy = sessionLockCopy({ ...(session as any), joins_locked: locked }, "host");
  const targetLocked = !locked;
  // Track the action the host actually took (locking vs unlocking) so the
  // pending label reflects the intent, not the optimistically-flipped state.
  const pendingActionRef = useRef<"lock" | "unlock" | null>(null);
  const [pendingAction, setPendingAction] = useState<"lock" | "unlock" | null>(null);

  const { t } = useI18n();
  const splitHalvesHostingAllowed = useFeatureFlag("split_halves_hosting")?.enabled === true;
  // Spec 018 FR-018-08 (D-075): "Delete session" is offered ONLY for a
  // never-used, not-yet-started session. The eligibility comes from the SAME
  // shared rule the MCP host_delete_session tool uses.
  const getEligibility = useServerFn(getSessionDeleteEligibility);
  const deleteSession = useServerFn(deleteSessionForever);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const eligibility = useQuery({
    queryKey: ["session-delete-eligibility", session.id],
    queryFn: () => getEligibility({ data: { session_id: session.id } }),
    enabled: authReady && !!user?.id && !!session?.id,
    staleTime: 60_000,
  });
  const deletable = eligibility.data?.deletable === true;
  const deleteMut = useMutation({
    mutationFn: () => deleteSession({ data: { session_id: session.id } }),
    onSuccess: async () => {
      setDeleteOpen(false);
      toast.success(t("session.delete.success"));
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      await invalidateSessionListCaches(qc);
      _onClose();
    },
    onError: (e: any) => {
      console.error("[manage-session] delete error", e);
      toast.error(t("session.delete.failed"));
    },
  });

  // Lock/unlock must stay inside this sheet. We patch the current session
  // cache from the server-confirmed result and never refetch the detail route,
  // avoiding the transient null-state that previously ejected hosts.
  const lockMut = useMutation({
    mutationFn: async () => {
      if (!authReady || !user?.id) {
        throw new Error("Sign in required before managing joins.");
      }
      if (!session?.id) {
        throw new Error("Session not loaded yet — try again in a moment.");
      }
      const call = () => toggleLock({ data: { session_id: session.id, locked: targetLocked } });
      const result: any = await call();
      if ((result as any)?.ok === false) {
        const err: any = new Error((result as any)?.message ?? "Couldn't update joins.");
        err.code = (result as any)?.error;
        err.correlation_id = (result as any)?.correlation_id;
        throw err;
      }
      return result;
    },
    onMutate: async () => {
      const action: "lock" | "unlock" = targetLocked ? "lock" : "unlock";
      pendingActionRef.current = action;
      setPendingAction(action);
      logManageSession(session.id, "lock:mutate", { from: locked, to: targetLocked });
      await qc.cancelQueries({ queryKey: ["session", session.id] });
      const previous = qc.getQueryData<any>(["session", session.id]);
      qc.setQueryData(["session", session.id], (prev: any) => {
        if (!prev?.session) return prev;
        return { ...prev, session: { ...prev.session, joins_locked: targetLocked } };
      });
      logManageSession(session.id, "cache:patch", {
        key: ["session", session.id],
        joins_locked: targetLocked,
      });
      toast.loading(action === "lock" ? t("manage.sheet.menu.locking") : t("manage.sheet.menu.reopening"), {
        id: `lock-${session.id}`,
      });
      return { previous };
    },
    onSuccess: async (res: any) => {
      const noop = !!res?.unchanged;
      const serverLocked = typeof res?.locked === "boolean" ? res.locked : targetLocked;
      qc.setQueryData(["session", session.id], (prev: any) => {
        if (!prev?.session) return prev;
        return { ...prev, session: { ...prev.session, joins_locked: serverLocked } };
      });
      logManageSession(session.id, "lock:success", {
        unchanged: noop,
        locked: serverLocked,
        correlation_id: res?.correlation_id ?? null,
      });
      toast.dismiss(`lock-${session.id}`);
      if (noop) {
        toast.message(serverLocked ? t("manage.lock.alreadyLocked") : t("manage.lock.alreadyOpen"));
      } else {
        toast.success(serverLocked ? t("manage.lock.locked") : t("manage.lock.unlocked"));
      }
      const keys = [
        ["host-dashboard", session.id],
        ["host-audit-log", session.id],
        ["session-change-history", session.id],
        ["session-access-state", session.id],
        ["my-access-request", session.id],
        ["my-access-requests"],
        ["nearby-sessions"],
        ["my-sessions-grouped"],
        ["my-joined-session-ids"],
      ];
      logManageSession(session.id, "cache:invalidate", { keys });
      await Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k as any })));
      // Refetch canonical session detail so any stale venue_city / status /
      // joins_locked value derived from the server join updates immediately.
      await qc.refetchQueries({ queryKey: ["session", session.id] });
      await qc.refetchQueries({ queryKey: ["host-dashboard", session.id] });
    },
    onError: (e: any, _vars, ctx) => {
      // Real error kept in telemetry + console for debugging.
      logManageSession(session.id, "lock:error", {
        message: e?.message ?? String(e),
        code: e?.code ?? null,
        correlation_id: e?.correlation_id ?? null,
        exhaustedRetry: !!e?.exhaustedRetry,
      });
      console.error("[manage-session] lock error", e);
      if (ctx?.previous !== undefined) {
        qc.setQueryData(["session", session.id], ctx.previous);
        logManageSession(session.id, "cache:patch", {
          key: ["session", session.id],
          rollback: true,
        });
      }
      toast.dismiss(`lock-${session.id}`);
      const f = friendlyError(e, "update joins");
      // Session no longer exists — keep the host-facing copy safe & offer a
      // one-tap return path; NEVER surface raw server strings.
      if (f.kind === "not_found") {
        toast.error(f.title, {
          description: f.description,
          action: {
            label: t("manage.sheet.toast.backToSessions"),
            onClick: () => {
              try {
                window.location.assign("/sessions");
              } catch {
                /* noop */
              }
            },
          },
        });
        return;
      }
      // Transient auth read failure — keep host on the Manage sheet, refresh
      // the session in the background, and let them retry with one tap.
      if (f.kind === "auth") {
        logManageSession(session.id, "lock:auth-retry", { message: String(e?.message ?? "") });
        toast.message(t("manage.sheet.toast.reconnecting"), {
          id: `lock-${session.id}`,
          description: t("manage.sheet.toast.reconnectingDesc"),
        });
        (async () => {
          try {
            await supabase.auth.refreshSession();
          } catch {
            /* noop */
          }
          toast.dismiss(`lock-${session.id}`);
          toast.message(t("manage.sheet.toast.ready"), {
            action: {
              label: t("manage.sheet.toast.retry"),
              onClick: () => lockMut.mutate(),
            },
          });
        })();
        return;
      }
      toast.error(t("manage.editor.toastFail"), {
        description: t("manage.cancel.toastFailDesc"),
      });
    },
    onSettled: () => {
      pendingActionRef.current = null;
      setPendingAction(null);
    },
  });

  // A cancelled session has nothing left to cancel: offering the control and
  // letting the submit fail with a generic "Please try again" was a 24 Dec
  // E2E finding. Hide it (the server would refuse it anyway).
  const alreadyCancelled = session.status === "cancelled";

  const items: Array<{
    icon: any;
    label: string;
    hint: string;
    onClick: () => void;
    tone?: "default" | "gold" | "danger";
  }> = [
    {
      icon: Pencil,
      label: t("manage.sheet.menu.edit"),
      hint: t("manage.sheet.menu.editHint"),
      onClick: () => openEditor("essentials"),
    },
    {
      icon: CalendarClock,
      label: t("manage.sheet.menu.reschedule"),
      hint: t("manage.sheet.menu.rescheduleHint"),
      onClick: () => openEditor("schedule"),
    },
    {
      icon: MapPin,
      label: t("manage.sheet.menu.venue"),
      hint: t("manage.sheet.menu.venueHint"),
      onClick: () => setView("venue"),
    },
    {
      icon: MessageSquareText,
      label: t("manage.sheet.menu.note"),
      hint: lockCopy.actionDisabledReason
        ? lockCopy.actionDisabledReason
        : t("manage.sheet.menu.noteHint"),
      onClick: () => {
        if (lockCopy.actionDisabledReason) {
          toast.message(lockCopy.actionDisabledReason);
          return;
        }
        openEditor("communication");
      },
    },

    {
      icon: locked ? LockOpen : Lock,
      // Pending label is derived from the ACTION the host took (captured in
      // onMutate), not the optimistically-flipped `locked` state — otherwise
      // clicking "Lock joins" would flash "Reopening joins…".
      label:
        lockMut.isPending && pendingAction
          ? pendingAction === "lock"
            ? t("manage.sheet.menu.locking")
            : t("manage.sheet.menu.reopening")
          : locked
            ? t("manage.sheet.menu.unlock")
            : t("manage.sheet.menu.lock"),
      hint: locked
        ? t("manage.sheet.menu.lockHintLocked")
        : !authReady
          ? t("manage.sheet.menu.lockHintChecking")
          : t("manage.sheet.menu.lockHint"),
      onClick: () => {
        if (lockMut.isPending) return;
        if (!authReady || !user?.id) {
          toast.message(t("manage.sheet.toast.checkingHost"));
          return;
        }
        lockMut.mutate();
      },
    },
    {
      icon: Sliders,
      label: t("manage.sheet.menu.format"),
      hint: t("manage.sheet.menu.formatHint"),
      onClick: () => setView("format"),
    },
    ...(SPLIT_HALVES_RELEASE_ENABLED && splitHalvesHostingAllowed &&
      (session.sport_name === "Football" || session.sport_name === "Futsal")
      ? [{
          icon: Sliders,
          label: t("manage.sheet.title.splitHalves"),
          hint: t("manage.sheet.menu.splitHalvesHint"),
          onClick: () => setView("split-halves"),
        }]
      : []),
    {
      icon: Users,
      label: t("manage.sheet.menu.access"),
      hint: t("manage.sheet.menu.accessHint"),
      onClick: () => setView("access"),
    },
    {
      icon: History,
      label: t("manage.sheet.menu.history"),
      hint: t("manage.sheet.menu.historyHint"),
      onClick: () => setView("history"),
    },
    ...(alreadyCancelled
      ? []
      : [
          {
            icon: Trash2,
            label: t("manage.sheet.menu.cancel"),
            hint: t("manage.sheet.menu.cancelHint"),
            onClick: () => setView("cancel"),
            tone: "danger" as const,
          },
        ]),
    ...(deletable
      ? [
          {
            icon: Trash,
            label: t("session.delete.action"),
            hint: t("session.delete.hint"),
            onClick: () => setDeleteOpen(true),
            tone: "danger" as const,
          },
        ]
      : []),
  ];

  const venueCity = resolveVenueCity(session as any);

  return (
    <>
      <LatestUpdateSummary session={session} />

      {(session.venue_name || venueCity.city) && (
        <div className="mb-2 flex items-center gap-2 rounded-2xl border border-border/60 bg-card/40 px-3 py-2 text-[12px] text-mist">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-glow" />
          <span className="min-w-0 flex-1 truncate">
            <span className="text-pearl">{session.venue_name || "Venue TBD"}</span>
            {venueCity.city && venueCity.city !== session.venue_name ? (
              <span className="text-mist"> · {venueCity.city}</span>
            ) : null}
          </span>
          {venueCity.source === "address" || venueCity.source === "name" ? (
            <span
              className="rounded-full border border-amber-300/40 bg-amber-300/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
              title={
                venueCity.source === "address"
                  ? t("manage.venue.cityInferred")
                  : t("manage.venue.cityUnavailable")
              }
            >
              {venueCity.source === "address" ? t("manage.venue.fromAddress") : t("manage.venue.noCity")}
            </span>
          ) : null}
        </div>
      )}
      <ul className="space-y-2">
        {items.map((item) => {
          const Icon = item.icon;
          const danger = item.tone === "danger";
          return (
            <li key={item.label}>
              <button
                type="button"
                onClick={item.onClick}
                disabled={
                  item.label.includes("joins") && (lockMut.isPending || !authReady || !session?.id)
                }
                data-session-lock-button={item.label.includes("joins") ? "true" : undefined}
                data-session-id={item.label.includes("joins") ? session.id : undefined}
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
                  <p className="mt-0.5 truncate text-[11px] text-mist">{item.hint}</p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {deletable && (
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("session.delete.confirmTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("session.delete.confirmBody", { title: session.title })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteMut.isPending}>
                {t("session.delete.keep")}
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={deleteMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  deleteMut.mutate();
                }}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deleteMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {t("session.delete.confirmCta")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Unified Session Command Editor                                             */
/* Essentials + Schedule in one scrollable pane, one Save = one server call = */
/* one audit row. All fields diff against the persisted `session` prop; only  */
/* real diffs travel to updateSessionFields.                                  */
/* -------------------------------------------------------------------------- */

function formatIsoHuman(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const day = d.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return `${time} · ${day}`;
}

function durationLabel(
  startIso: string,
  endIso: string | null,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (!startIso || !endIso) return t("manage.editor.durationOpen");
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return t("manage.editor.durationInvalid");
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return t("manage.editor.durationMin", { n: mins });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

const IMPACT_KEYS: Record<string, string> = {
  "Title change is announced to joined players.": "manage.editor.impact.title",
  "Time change notifies the squad (push + chat).": "manage.editor.impact.time",
  "Capacity change re-evaluates waitlist promotion.": "manage.editor.impact.capacity",
  "Fee change is visible to players immediately.": "manage.editor.impact.fee",
  "Cosmetic edit — no notification sent.": "manage.editor.impact.cosmetic",
};

function UnifiedEditorView({
  session,
  initialSection,
  capacityManagedByLineup,
  onBack,
  onDone,
}: {
  session: SessionLite;
  initialSection: EditorSection;
  /**
   * True while an enabled lineup owns the booking capacity, or while the
   * lineup settings are still unknown. The raw number input must not offer a
   * value the database will refuse.
   */
  capacityManagedByLineup: boolean;
  onBack: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const update = useServerFn(updateSessionFields);

  // Canonical editor model — single source of truth for draft + diff.
  const [snapshot, setSnapshot] = useState<SessionDraftSnapshot>(() =>
    snapshotFromSession(session),
  );
  const [draft, setDraft] = useState<SessionDraft>(() =>
    draftFromSnapshot(snapshotFromSession(session)),
  );

  // Latest server snapshot (updates every time the session prop refetches).
  // Separate from `snapshot` (the editor baseline) so we can detect
  // "changed elsewhere" divergence while the user is editing.
  const [serverSnapshot, setServerSnapshot] = useState<SessionDraftSnapshot>(() =>
    snapshotFromSession(session),
  );

  // If the persisted session prop changes underneath us AND the editor has
  // no local edits, adopt the new baseline. If dirty, leave draft alone —
  // the stale-session banner (below) surfaces the divergence.
  useEffect(() => {
    const nextSnap = snapshotFromSession(session);
    setServerSnapshot(nextSnap);
    setSnapshot((prev) => {
      const noLocalEdits = Object.keys(computeSessionDraftDiff(draft, prev)).length === 0;
      if (noLocalEdits) setDraft(draftFromSnapshot(nextSnap));
      return noLocalEdits ? nextSnap : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    session.title,
    session.description,
    session.capacity,
    session.fee_cents,
    session.min_skill,
    session.start_at,
    session.end_at,
  ]);

  // Server diverged from the baseline the user is editing against.
  const serverDivergedFromBaseline = useMemo(() => {
    return (
      serverSnapshot.title !== snapshot.title ||
      (serverSnapshot.description ?? null) !== (snapshot.description ?? null) ||
      serverSnapshot.capacity !== snapshot.capacity ||
      serverSnapshot.fee_cents !== snapshot.fee_cents ||
      (serverSnapshot.min_skill ?? null) !== (snapshot.min_skill ?? null) ||
      serverSnapshot.start_at !== snapshot.start_at ||
      (serverSnapshot.end_at ?? null) !== (snapshot.end_at ?? null)
    );
  }, [serverSnapshot, snapshot]);

  // Named aliases so existing JSX bindings remain unchanged.
  const title = draft.title;
  const setTitle = (v: string) => setDraft((d) => ({ ...d, title: v }));
  const description = draft.description;
  const setDescription = (v: string) => setDraft((d) => ({ ...d, description: v }));
  const capacity = draft.capacity;
  const setCapacity = (v: string) => setDraft((d) => ({ ...d, capacity: v }));
  const fee = draft.fee;
  const setFee = (v: string) => setDraft((d) => ({ ...d, fee: v }));
  const minSkill = draft.minSkill;
  const setMinSkill = (v: string) => setDraft((d) => ({ ...d, minSkill: v }));
  const start = draft.startLocal;
  const setStart = (v: string) => setDraft((d) => ({ ...d, startLocal: v }));
  const end = draft.endLocal;
  const setEnd = (v: string) => setDraft((d) => ({ ...d, endLocal: v }));

  const startIso = localInputToIso(start);
  const endIso = localInputToIso(end);
  const endBeforeStart = !!(startIso && endIso && new Date(endIso) < new Date(startIso));

  const patch = useMemo(() => computeSessionDraftDiff(draft, snapshot), [draft, snapshot]);
  const dirty = Object.keys(patch).length > 0;
  const guard = useDirtyGuard({ dirty });

  const communicationRef = React.useRef<HTMLDivElement | null>(null);
  const essentialsRef = React.useRef<HTMLDivElement | null>(null);
  const scheduleRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el =
      initialSection === "schedule"
        ? scheduleRef.current
        : initialSection === "communication"
          ? communicationRef.current
          : essentialsRef.current;
    el?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [initialSection]);

  const mut = useMutation({
    mutationFn: () => {
      if (!dirty) throw new Error("Nothing changed");
      if (endBeforeStart) throw new Error("End must be after start");
      return update({ data: { session_id: session.id, patch: patch as any } });
    },
    onSuccess: async (res: any) => {
      toast.success(
        res?.priority === "high"
          ? t("manage.editor.toastNotified")
          : res?.priority === "medium"
            ? t("manage.note.toastSent")
            : t("manage.editor.toastSaved"),
      );
      // Reset baseline from the persisted server result — no local-first.
      const nextSnap = applyPersistedSessionResult(snapshot, res);
      setSnapshot(nextSnap);
      setDraft(draftFromSnapshot(nextSnap));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["session", session.id] }),
        qc.invalidateQueries({ queryKey: ["session-change-history", session.id] }),
        invalidateSessionListCaches(qc),
      ]);
      onDone();
    },
    onError: (e: any) => {
      console.error("[manage-session] save error", e);
      const message = String(e?.message ?? e ?? "");
      if (message.includes("CAPACITY_BELOW_OCCUPIED")) {
        toast.error(t("manage.editor.toastFail"), {
          description: t("manage.editor.errCapBelow"),
        });
        return;
      }
      if (message.includes("CAPACITY_MANAGED_BY_LINEUP")) {
        toast.error(t("manage.editor.toastFail"), {
          description: t("manage.editor.errCapLineup"),
        });
        return;
      }
      toast.error(t("manage.editor.toastFail"), { description: t("manage.cancel.toastFailDesc") });
    },
  });

  // Field-level validation — kept scoped to what the server actually enforces
  // via updateSessionFields (title trim, capacity>=2, fee>=0, min_skill enum,
  // end>=start). Domain/server errors still surface via the retry banner + toast.
  const trimmedTitle = title.trim();
  const capNum = capacity === "" ? NaN : Number(capacity);
  const feeNum = fee === "" ? NaN : Number(fee);
  const fieldErrors = {
    title:
      trimmedTitle.length === 0
        ? t("manage.editor.err.titleRequired")
        : trimmedTitle.length > 120
          ? t("manage.editor.err.titleLong")
          : null,
    capacity:
      capacity === "" || !Number.isFinite(capNum)
        ? t("manage.editor.err.capRequired")
        : capNum < 2
          ? t("manage.editor.err.capMin")
          : capNum > 200
            ? t("manage.editor.err.capMax")
            : null,
    fee:
      fee === "" || !Number.isFinite(feeNum)
        ? t("manage.editor.err.feeRequired")
        : feeNum < 0
          ? t("manage.editor.err.feeNegative")
          : null,
    end: endBeforeStart ? t("manage.editor.err.endAfterStart") : null,
  } as const;
  const hasFieldErrors = Object.values(fieldErrors).some((v) => v);

  const impact = computeChangeImpact(patch);

  const jumpTo = (section: EditorSection) => {
    const el =
      section === "schedule"
        ? scheduleRef.current
        : section === "communication"
          ? communicationRef.current
          : essentialsRef.current;
    el?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const rail: Array<{
    key: EditorSection | "venue" | "history" | "danger";
    label: string;
    status: "active" | "deferred";
    deferredCopy?: string;
  }> = [
    { key: "essentials", label: t("manage.editor.railEssentials"), status: "active" },
    { key: "schedule", label: t("manage.editor.railSchedule"), status: "active" },
    { key: "communication", label: t("manage.editor.railCommunication"), status: "active" },
    {
      key: "venue",
      label: t("manage.editor.railVenue"),
      status: "deferred",
      deferredCopy: t("manage.editor.deferredVenue"),
    },
    {
      key: "history",
      label: t("manage.editor.railHistory"),
      status: "deferred",
      deferredCopy: t("manage.editor.deferredHistory"),
    },
    {
      key: "danger",
      label: t("manage.editor.railDanger"),
      status: "deferred",
      deferredCopy: t("manage.editor.deferredDanger"),
    },
  ];

  // Stale-session detection: server row (session prop) has diverged from
  // the editor baseline (snapshot) while the draft is dirty. When clean,
  // the snapshotFromSession effect already adopts the new baseline.
  const serverDivergent = useMemo(() => {
    const serverSnap = snapshotFromSession(session);
    const changed: string[] = [];
    if (serverSnap.title !== snapshot.title) changed.push(t("manage.editor.changed.title"));
    if ((serverSnap.description ?? null) !== (snapshot.description ?? null))
      changed.push(t("manage.editor.description"));
    if (serverSnap.capacity !== snapshot.capacity) changed.push(t("manage.editor.capacity"));
    if (serverSnap.fee_cents !== snapshot.fee_cents) changed.push(t("manage.history.field.fee"));
    if ((serverSnap.min_skill ?? null) !== (snapshot.min_skill ?? null)) changed.push(t("manage.editor.changed.skill"));
    if (serverSnap.start_at !== snapshot.start_at) changed.push(t("manage.editor.kickoff"));
    if ((serverSnap.end_at ?? null) !== (snapshot.end_at ?? null)) changed.push(t("manage.history.field.end_at"));
    return changed;
  }, [session, snapshot, t]);

  const [staleDismissed, setStaleDismissed] = useState(false);
  const showStaleBanner = dirty && serverDivergent.length > 0 && !staleDismissed;

  const adoptServerBaseline = () => {
    const nextSnap = snapshotFromSession(session);
    setSnapshot(nextSnap);
    setDraft(draftFromSnapshot(nextSnap));
    setStaleDismissed(false);
    toast.success(t("manage.editor.refreshed"));
  };

  return (
    <div className="md:grid md:grid-cols-[180px_1fr] md:gap-6">
      {/* SECTION RAIL (desktop) + jump bar (mobile) ---------------------- */}
      <aside className="mb-3 md:mb-0">
        <nav
          aria-label={t("manage.editor.sectionsAria")}
          className="flex gap-2 overflow-x-auto md:sticky md:top-2 md:flex-col md:gap-1 md:overflow-visible"
        >
          {rail.map((s) =>
            s.status === "active" ? (
              <button
                key={s.key}
                type="button"
                onClick={() =>
                  (s.key === "essentials" || s.key === "schedule" || s.key === "communication") &&
                  jumpTo(s.key)
                }
                className="shrink-0 rounded-lg border border-border bg-card/50 px-3 py-2 text-left text-[12px] text-pearl transition hover:border-emerald-core/60"
              >
                {s.label}
              </button>
            ) : (
              <div
                key={s.key}
                role="note"
                aria-disabled="true"
                className="shrink-0 select-none rounded-lg border border-dashed border-border/50 px-3 py-2 text-left text-[12px] text-mist"
              >
                <span className="block font-semibold text-mist/80">{s.label}</span>
                <span className="mt-0.5 block text-[10px] leading-snug text-mist">
                  {s.deferredCopy}
                </span>
              </div>
            ),
          )}
        </nav>
      </aside>

      <div className="flex flex-col gap-4 pb-[calc(env(safe-area-inset-bottom)+6.5rem)]">
        {showStaleBanner && (
          <div
            role="status"
            className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-[12px] text-pearl"
          >
            <p className="font-semibold text-gold">{t("manage.editor.stale.title")}</p>
            <p className="mt-1 text-mist">
              {t("manage.editor.stale.body")}{" "}
              <span className="text-pearl">{serverDivergent.join(", ")}</span>.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={adoptServerBaseline}
                className="rounded-md border border-gold/60 bg-gold/20 px-3 py-1 text-[11px] font-bold text-gold hover:bg-gold/30"
              >
                {t("manage.editor.reviewLatest")}
              </button>
              <button
                type="button"
                onClick={() => setStaleDismissed(true)}
                className="rounded-md border border-border bg-card/50 px-3 py-1 text-[11px] text-pearl hover:border-emerald-core/60"
              >
                {t("manage.editor.keepEditing")}
              </button>
            </div>
          </div>
        )}
        {mut.isError && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-pearl"
          >
            <p className="font-semibold text-destructive">{t("manage.editor.saveFailed")}</p>
            <p className="mt-1 text-mist">
              {friendlyError(mut.error, "save your changes").description} {t("manage.editor.draftPreserved")}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => mut.mutate()}
                disabled={mut.isPending || hasFieldErrors || !dirty}
                className="rounded-md border border-emerald-core/60 bg-emerald-core/20 px-3 py-1 text-[11px] font-bold text-emerald-glow hover:bg-emerald-core/30 disabled:opacity-50"
              >
                {t("manage.editor.tryAgain")}
              </button>
              <button
                type="button"
                onClick={adoptServerBaseline}
                className="rounded-md border border-gold/60 bg-gold/20 px-3 py-1 text-[11px] font-bold text-gold hover:bg-gold/30"
              >
                {t("manage.editor.reviewLatest")}
              </button>
              <button
                type="button"
                onClick={() => mut.reset()}
                className="rounded-md border border-border bg-card/50 px-3 py-1 text-[11px] text-pearl hover:border-emerald-core/60"
              >
                {t("manage.editor.keepEditing")}
              </button>
            </div>
          </div>
        )}
        {/* ESSENTIALS ------------------------------------------------------ */}
        <section ref={essentialsRef} className="space-y-3">
          <SectionHeader label={t("manage.editor.essentials")} hint={t("manage.editor.essentialsHint")} />
          <Field label={t("manage.editor.title")}>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={!!fieldErrors.title}
            />
            {fieldErrors.title && (
              <p className="mt-1 text-[11px] text-destructive">{fieldErrors.title}</p>
            )}
          </Field>
          <Field label={t("manage.editor.description")} hint={t("manage.editor.descriptionHint")}>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Field label={t("manage.editor.capacity")}>
                <Input
                  type="number"
                  min={2}
                  max={200}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  disabled={capacityManagedByLineup}
                  aria-invalid={!!fieldErrors.capacity}
                  aria-describedby={
                    capacityManagedByLineup ? "capacity-lineup-hint" : undefined
                  }
                />
                {fieldErrors.capacity && (
                  <p className="mt-1 text-[11px] text-destructive">{fieldErrors.capacity}</p>
                )}
              </Field>
              {/* Outside the <label> so it stays out of the input's accessible name. */}
              {capacityManagedByLineup && (
                <p id="capacity-lineup-hint" className="mt-1 text-[10px] text-mist/80">
                  {t("manage.editor.capacityLineup")}
                </p>
              )}
            </div>
            <Field label={t("manage.editor.fee", { currency: session.currency })}>
              <Input
                type="number"
                min={0}
                step="0.50"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                aria-invalid={!!fieldErrors.fee}
              />
              {fieldErrors.fee && (
                <p className="mt-1 text-[11px] text-destructive">{fieldErrors.fee}</p>
              )}
            </Field>
          </div>
          <Field label={t("manage.editor.minSkill")}>
            <select
              value={minSkill}
              onChange={(e) => setMinSkill(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-input bg-card px-3 text-sm text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60"
            >
              <option value="">{t("manage.editor.skill.any")}</option>
              <option value="beginner">{t("manage.editor.skill.beginner")}</option>
              <option value="intermediate">{t("manage.editor.skill.intermediate")}</option>
              <option value="advanced">{t("manage.editor.skill.advanced")}</option>
              <option value="pro">{t("manage.editor.skill.pro")}</option>
            </select>
          </Field>
          {/* Spec 017 FR-017-70: rename the share link; old links keep working. */}
          <SessionLinkEditor
            sessionId={session.id}
            currentSlug={session.slug ?? null}
            title={title || session.title}
            startAt={startIso || session.start_at}
            endAt={endIso || session.end_at}
          />
        </section>

        {/* SCHEDULE -------------------------------------------------------- */}
        <section ref={scheduleRef} className="space-y-3">
          <SectionHeader label={t("manage.editor.schedule")} hint={t("manage.editor.scheduleHint")} />
          <Field label={t("manage.editor.kickoff")}>
            <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            <p className="mt-1 text-[10px] text-mist">{formatIsoHuman(startIso)}</p>
          </Field>
          <Field label={t("manage.editor.endOptional")}>
            <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
            <p className="mt-1 text-[10px] text-mist">{formatIsoHuman(endIso)}</p>
          </Field>
          <div className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
            {t("manage.editor.duration")}{" "}
            <span className={endBeforeStart ? "text-destructive" : "text-pearl"}>
              {startIso ? durationLabel(startIso, endIso, t) : "—"}
            </span>
            {endBeforeStart && <span className="ml-2 text-destructive">{t("manage.editor.endBeforeStartInline")}</span>}
          </div>
        </section>

        {/* COMMUNICATION --------------------------------------------------- */}
        <section ref={communicationRef} className="space-y-3">
          <SectionHeader
            label={t("manage.editor.communication")}
            hint={t("manage.editor.communicationHint")}
          />
          <NoteView session={session} embedded onDone={onDone} onBack={() => {}} />
        </section>

        {/* CHANGE IMPACT --------------------------------------------------- */}
        {impact.length > 0 && (
          <section className="space-y-2 rounded-xl border border-gold/30 bg-gold/5 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
              {t("manage.editor.impactTitle")}
            </p>
            <ul className="space-y-1 text-[12px] text-pearl">
              {impact.map((line, i) => (
                <li key={i}>• {IMPACT_KEYS[line] ? t(IMPACT_KEYS[line]) : line}</li>
              ))}
            </ul>
          </section>
        )}

        {/* STALE-SESSION BANNER -------------------------------------------- */}
        {serverDivergedFromBaseline && (
          <section className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
            <p className="text-[12px] font-semibold text-amber-200">
              {t("manage.editor.stale.short")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const fresh = serverSnapshot;
                  setSnapshot(fresh);
                  setDraft(draftFromSnapshot(fresh));
                }}
                className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25"
              >
                {t("manage.editor.reviewLatest")}
              </button>
              <button
                type="button"
                onClick={() => setSnapshot(serverSnapshot)}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-mist hover:text-pearl"
              >
                {t("manage.editor.keepEditing")}
              </button>
            </div>
          </section>
        )}

        {/* STICKY ACTIONS -------------------------------------------------- */}
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-emerald-core/25 bg-background/95 px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] shadow-[0_-12px_25px_-18px_rgba(0,0,0,0.9)] backdrop-blur-md">
          {dirty && <p className="mb-2 text-center text-[11px] text-gold">{t("manage.common.unsaved")}</p>}
          <Actions
            onBack={() => guard(onBack)}
            onSave={() => mut.mutate()}
            saving={mut.isPending}
            saveDisabled={!dirty || hasFieldErrors || mut.isPending || serverDivergedFromBaseline}
          />
        </div>
      </div>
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
  const { t } = useI18n();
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
  // Canonical baseline — snapshot of the last server-persisted venue truth.
  // Confirmation card derives "Unsaved venue change" from this via
  // deriveVenueSelectionState. Reset after every successful save.
  const [persistedBaseline, setPersistedBaseline] = useState<VenueDraftSnapshot>(() =>
    snapshotVenueDraft(
      venueDraftFromSessionValue({
        venue_id: session.venue_id ?? null,
        venue_name: session.venue_name ?? "",
        venue_address: session.venue_address ?? "",
        venue_city: session.venue_city ?? null,
        lat: session.lat ?? null,
        lng: session.lng ?? null,
        venue_type: (session.venue_type as "indoor" | "outdoor") ?? null,
      }),
    ),
  );
  const [validity, setValidity] = useState<{
    valid: boolean;
    ready: boolean;
    error: string | null;
    issues: string[];
  }>({ valid: true, ready: false, error: null, issues: [] });
  const [attemptedSave, setAttemptedSave] = useState(false);
  // Inline error banner state — surfaced above the venue field so the user
  // sees exactly what failed to save (server error, network issue, or
  // client-side validation). Cleared on any successful save or field edit.
  const [saveError, setSaveError] = useState<string | null>(null);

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
      if ((venue.venue_id ?? null) !== (session.venue_id ?? null)) patch.venue_id = venue.venue_id;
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
      setSaveError(null);
      toast.success(t("manage.venue.toastOk"));

      // Reset canonical baseline from the current committed venue values.
      // Server truth is authoritative — cache patch below matches it and
      // the realtime `sessions UPDATE` subscriber reconciles any drift.
      setPersistedBaseline(
        snapshotVenueDraft(
          applyPersistedVenueResult({
            venue_id: venue.venue_id,
            venue_name: venue.venue_name.trim() || null,
            venue_address: venue.venue_address.trim() || null,
            lat: venue.lat,
            lng: venue.lng,
            city: venue.venue_city ?? null,
            indoor: venue.venue_type === "indoor",
          }),
        ),
      );
      // In-place cache patch so the new venue + map are visible immediately
      // (no session refetch, no "Session not found" race). Matches BUG 1 fix.
      qc.setQueryData(["session", session.id], (prev: any) => {
        if (!prev?.session) return prev;
        return {
          ...prev,
          session: {
            ...prev.session,
            venue_id: venue.venue_id ?? null,
            venue_name: venue.venue_name.trim() || null,
            venue_address: venue.venue_address.trim() || null,
            venue_city: venue.venue_city ?? null,
            lat: venue.lat ?? null,
            lng: venue.lng ?? null,
            venue_type: venue.venue_type,
          },
        };
      });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => {
      console.error("[manage-session] venue save error", e);
      const f = friendlyError(e, "save the venue");
      setSaveError(f.description);
      toast.error(f.title, { description: f.description });
    },
  });

  const saveDisabled = !dirty || !validity.valid || !validity.ready || mut.isPending;

  return (
    <div
      className="space-y-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      style={{ maxHeight: "calc(100dvh - 8rem)", overflowY: "auto" }}
    >
      <p className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
        {t("manage.venue.intro")}
      </p>
      {/* Inline error banner — server or client-side failure detail. Cleared
          automatically when the user edits a venue field or a save succeeds. */}
      {(saveError || (attemptedSave && !validity.valid)) && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-[12px] text-destructive motion-safe:animate-fade-in"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {saveError ?? t("manage.venue.fixFields")}
              </p>
              {(validity.issues?.length ?? 0) > 0 && (
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px] opacity-90">
                  {validity.issues.map((iss, i) => (
                    <li key={i}>{iss}</li>
                  ))}
                </ul>
              )}
              {!validity.issues?.length && validity.error && (
                <p className="mt-1 text-[11px] opacity-90">{validity.error}</p>
              )}
            </div>
          </div>
        </div>
      )}

      <SessionVenueField
        value={venue}
        onChange={(v) => {
          setSaveError(null);
          setVenue(v);
        }}
        sportId={session.sport_id ?? null}
        sportSlug={session.sport_slug ?? null}
        sportLabel={session.sport_name ?? null}
        onValidityChange={setValidity}
        showError={attemptedSave}
        persistedBaseline={persistedBaseline}
      />
      {!validity.ready && (
        <p className="text-[11px] text-mist">{t("manage.venue.mapInit")}</p>
      )}
      {dirty && <p className="text-[11px] text-gold">{t("manage.common.unsaved")}</p>}
      <div className="sticky bottom-0 -mx-1 border-t border-border bg-background/95 px-1 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur-md">
        <Actions
          onBack={() => guard(onBack)}
          onSave={() => {
            setAttemptedSave(true);
            if (!validity.valid) {
              toast.error(validity.error ?? t("manage.venue.incomplete"));
              return;
            }
            if (!validity.ready) {
              toast.message(t("manage.venue.mapLoading"));
              return;
            }
            mut.mutate();
          }}
          saving={mut.isPending}
          saveLabel={t("manage.common.saveChanges")}
          saveDisabled={saveDisabled}
        />
      </div>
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
  embedded = false,
}: {
  session: SessionLite;
  onBack: () => void;
  onDone: () => void;
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const send = useServerFn(sendSessionPlayerUpdate);
  const [note, setNote] = useState("");
  const trimmed = note.trim();
  const MAX = 500;
  const tooLong = trimmed.length > MAX;

  // Stable per-intended-send idempotency key. Rotates only on confirmed
  // durable success — a retry after a recoverable failure reuses the same
  // key so the RPC short-circuits and returns the original result.
  const requestIdRef = React.useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const mut = useMutation({
    mutationFn: () => {
      if (!trimmed) throw new Error("Write a quick note for the squad");
      if (tooLong) throw new Error(`Note is too long (max ${MAX} characters)`);
      return send({
        data: {
          session_id: session.id,
          message: trimmed,
          client_request_id: requestIdRef.current,
        },
      });
    },

    onSuccess: (res: any) => {
      toast.success(res?.idempotent ? t("manage.note.toastAlready") : t("manage.note.toastSent"));
      setNote("");
      // Rotate key so the next intended send is its own request.
      requestIdRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      onDone();
    },
    onError: (e: any) => {
      console.error("[manage-session] send note error", e);
      toast.error(t("manage.note.toastFail"), { description: t("manage.cancel.toastFailDesc") });
    },
  });

  const disabled = !trimmed || tooLong || mut.isPending;

  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-border bg-card/50 p-3 text-[11px] text-mist">
        <span className="block font-semibold text-pearl">{t("manage.note.intro.title")}</span>
        {t("manage.note.intro.body")}
      </p>
      <Field label={t("manage.note.messageLabel")}>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          maxLength={MAX + 50}
          placeholder={t("manage.note.placeholder")}
        />
        <p className={`mt-1 text-[10px] ${tooLong ? "text-destructive" : "text-mist"}`}>
          {trimmed.length}/{MAX}
        </p>
      </Field>
      {embedded ? (
        <div className="mt-2 flex w-full justify-stretch border-t border-border/50 pt-3 sm:justify-end">
          <PremiumButton
            variant="primary"
            size="md"
            loading={mut.isPending}
            disabled={disabled}
            onClick={() => mut.mutate()}
            className="min-h-[44px] w-full sm:w-auto"
          >
            <Save className="h-4 w-4" />
            {t("manage.note.send")}
          </PremiumButton>
        </div>
      ) : (
        <Actions
          onBack={onBack}
          onSave={() => mut.mutate()}
          saving={mut.isPending}
          saveLabel={t("manage.note.send")}
          saveDisabled={disabled}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Change history                                                             */
/* -------------------------------------------------------------------------- */

// Plain-language labels for every change-log field the server writes.
// Never surface the raw column name to the founder — fall back to
// "Update" / "Note" instead of dumping identifiers.
const HISTORY_FIELD_LABEL: Record<string, string> /* i18n keys */ = {
  title: "manage.history.field.title",
  description: "manage.history.field.description",
  start_at: "manage.history.field.start_at",
  end_at: "manage.history.field.end_at",
  venue_name: "manage.history.field.venue",
  venue: "manage.history.field.venue",
  venue_city: "manage.history.field.venue_city",
  venue_address: "manage.history.field.venue_address",
  map_pin: "manage.history.field.map_pin",
  joins_locked: "manage.history.field.joins_locked",
  sport_settings: "manage.history.field.format",
  play_format: "manage.history.field.format",
  game_template: "manage.history.field.game_template",
  min_skill: "manage.history.field.min_skill",
  min_games_per_team: "manage.history.field.min_games_per_team",
  include_host: "manage.history.field.include_host",
  gender: "manage.history.field.gender",
  photographer: "manage.history.field.photographer",
  recurrence_rule: "manage.history.field.recurrence_rule",
  cancelled: "manage.history.field.cancelled",
  player_note: "manage.history.field.player_note",
  payment_qr: "manage.history.field.payment_qr",
  fee_cents: "manage.history.field.fee",
  currency: "manage.history.field.currency",
  club_id: "manage.history.field.club_id",
  access: "manage.history.field.access",
  visibility: "manage.history.field.visibility",
};

// Category → matching change-log fields. Used by the filter chips and by
// the "Latest update" summary on the Manage sheet header.
const HISTORY_CATEGORIES: Record<
  "all" | "lock" | "reschedule" | "venue" | "access" | "cancel",
  { label: string; fields: string[] }
> = {
  all: { label: "manage.history.filter.all", fields: [] },
  lock: { label: "manage.history.filter.lock", fields: ["joins_locked"] },
  reschedule: { label: "manage.history.filter.reschedule", fields: ["start_at", "end_at"] },
  venue: {
    label: "manage.history.filter.venue",
    fields: [
      "venue",
      "venue_name",
      "venue_address",
      "venue_city",
      "venue_id",
      "venue_type",
      "venue_pin",
      "map_pin",
    ],
  },
  access: {
    label: "manage.history.filter.access",
    fields: ["access", "visibility", "gender", "club_id"],
  },
  cancel: { label: "manage.history.filter.cancel", fields: ["cancelled", "status"] },
};

type HistoryFilter = keyof typeof HISTORY_CATEGORIES;

function categorizeHistoryEntry(field: string | null | undefined): HistoryFilter | null {
  if (!field) return null;
  for (const key of Object.keys(HISTORY_CATEGORIES) as HistoryFilter[]) {
    if (key === "all") continue;
    if (HISTORY_CATEGORIES[key].fields.includes(field)) return key;
  }
  return null;
}

function HistoryView({ session, onBack }: { session: SessionLite; onBack: () => void }) {
  const { t } = useI18n();
  const fn = useServerFn(getSessionChangeHistory);
  const query = useQuery({
    queryKey: ["session-change-history", session.id],
    queryFn: () => fn({ data: { session_id: session.id, limit: 50 } }),
    staleTime: 30_000,
  });
  const { data, isLoading, isError, refetch, isFetching } = query;
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const entries = (data?.entries ?? []) as Array<any>;
  const filtered =
    filter === "all" ? entries : entries.filter((e) => categorizeHistoryEntry(e.field) === filter);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(HISTORY_CATEGORIES) as HistoryFilter[]).map((key) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                active
                  ? "border-emerald-glow bg-emerald-core/20 text-pearl"
                  : "border-border bg-card/60 text-mist hover:text-pearl"
              }`}
            >
              {t(HISTORY_CATEGORIES[key].label)}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex h-24 items-center justify-center text-mist">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card/50 p-4 text-center">
          <p className="text-[13px] text-pearl">{t("manage.history.loadFailed")}</p>
          <p className="mt-1 text-[11px] text-mist">{t("manage.history.checkConnection")}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="mt-3 rounded-full border border-emerald-glow bg-emerald-core/20 px-4 py-1.5 text-[12px] font-semibold text-pearl disabled:opacity-60"
          >
            {isFetching ? t("manage.history.retrying") : t("manage.history.retry")}
          </button>
        </div>
      ) : !filtered.length ? (
        <p className="rounded-xl border border-border bg-card/50 p-4 text-center text-[12px] text-mist">
          {entries.length === 0 ? t("manage.history.emptyAll") : t("manage.history.emptyFilter")}
        </p>
      ) : (
        <ol className="space-y-2">
          {filtered.map((e: any) => (
            <li key={e.id} className="rounded-xl border border-border bg-card/60 p-3">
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
                  {HISTORY_FIELD_LABEL[e.field as string]
                    ? t(HISTORY_FIELD_LABEL[e.field as string])
                    : e.priority === "high" || e.priority === "medium"
                      ? t("manage.history.update")
                      : t("manage.history.note")}
                </p>
                <p className="ml-auto text-[10px] text-mist">
                  {new Date(e.created_at).toLocaleString(undefined, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true,
                  })}
                </p>
              </div>
              <p className="mt-1 text-[13px] text-pearl">{e.summary}</p>
              {e.actor_name ? (
                <p className="mt-1 text-[11px] text-mist">{t("manage.history.by", { name: e.actor_name })}</p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        onClick={onBack}
        className="w-full rounded-xl border border-border bg-card py-2 text-sm font-semibold text-mist hover:text-pearl"
      >
        {t("manage.common.back")}
      </button>
    </div>
  );
}

/**
 * Compact "Latest update" summary shown on the Manage sheet header — reads
 * the most recent change-history entry from the same cached query. Silent
 * on loading/error so the menu never shows raw failures.
 */
function LatestUpdateSummary({ session }: { session: SessionLite }) {
  const { t } = useI18n();
  const fn = useServerFn(getSessionChangeHistory);
  const { data } = useQuery({
    queryKey: ["session-change-history", session.id],
    queryFn: () => fn({ data: { session_id: session.id, limit: 50 } }),
    staleTime: 30_000,
  });
  const latest = (data?.entries ?? [])[0] as any | undefined;
  if (!latest) return null;
  const label = t(HISTORY_FIELD_LABEL[latest.field as string] ?? "manage.history.update");
  const when = new Date(latest.created_at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return (
    <div className="mb-2 rounded-2xl border border-border/60 bg-card/40 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
        {t("manage.sheet.latest", { label })}
      </p>
      <p className="mt-0.5 truncate text-[12px] text-pearl">{latest.summary}</p>
      <p className="text-[10px] text-mist">
        {when}
        {latest.actor_name ? ` · ${latest.actor_name}` : ""}
      </p>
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
  const { t } = useI18n();
  const qc = useQueryClient();
  const fn = useServerFn(cancelSessionWithBroadcast);
  const [reason, setReason] = useState<"host" | "weather" | "venue" | "other">("host");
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
      toast.success(t("manage.cancel.toastOk"));
      qc.invalidateQueries({ queryKey: ["session", session.id] });
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] });
      void invalidateSessionListCaches(qc);
      onDone();
    },
    onError: (e: any) => {
      console.error("[manage-session] cancel error", e);
      // A session that has already ended is refused by the server. Telling the
      // host to "try again" asks for the one action that can never succeed, so
      // when that is the refusal, show the server's own sentence instead.
      const message = String((e as any)?.message ?? "");
      if (message.includes("already ended") || message.includes("already been cancelled")) {
        toast.error(t("manage.cancel.toastFail"), { description: message });
        return;
      }
      toast.error(t("manage.cancel.toastFail"), { description: t("manage.cancel.toastFailDesc") });
    },
  });

  const reasons = useMemo(
    () => [
      { v: "host", l: t("manage.cancel.reason.host") },
      { v: "weather", l: t("manage.cancel.reason.weather") },
      { v: "venue", l: t("manage.cancel.reason.venue") },
      { v: "other", l: t("manage.cancel.reason.other") },
    ],
    [t],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-[12px] text-destructive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          {t("manage.cancel.warning")}
        </p>
      </div>
      <Field label={t("manage.cancel.reason")}>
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
      <Field label={t("manage.cancel.noteLabel")}>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder={t("manage.cancel.notePlaceholder")}
        />
      </Field>
      <label className="flex items-start gap-2 rounded-xl border border-border bg-card/60 p-3 text-[12px] text-mist">
        <input
          type="checkbox"
          checked={confirm}
          onChange={(e) => setConfirm(e.target.checked)}
          className="mt-0.5"
        />
        <span>{t("manage.cancel.confirm")}</span>
      </label>
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-mist hover:text-pearl"
        >
          {t("manage.common.back")}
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
          {t("manage.sheet.menu.cancel")}
        </PremiumButton>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

function SectionHeader({ label, hint }: { label: string; hint?: string }) {
  return (
    <div>
      <p className="font-display text-sm font-bold text-pearl">{label}</p>
      {hint && <p className="text-[11px] text-mist">{hint}</p>}
    </div>
  );
}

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
  saveLabel,
  saveDisabled = false,
}: {
  onBack: () => void;
  onSave: () => void;
  saving: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2 pt-1">
      <button
        type="button"
        onClick={onBack}
        className="flex-1 rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-mist hover:text-pearl"
      >
        {t("manage.common.back")}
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
        {saveLabel ?? t("manage.common.saveChanges")}
      </PremiumButton>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Format editor — game_template, play_format, min_games_per_team,            */
/* include_host, plus sport-specific settings via SportSettingsPanel.         */
/* Reuses updateSessionFields (→ session_change_log audit) and                */
/* updateSessionSportSettings (→ atomic RPC audit). Refetches on save.        */
/* -------------------------------------------------------------------------- */

const PLAY_FORMAT_OPTIONS: Record<string, string[]> = {
  Football: ["5v5", "7v7", "9v9", "11v11"],
  Futsal: ["4v4", "5v5", "6v6"],
};

const GAME_TEMPLATES: Array<{ v: "casual" | "king_stay" | "league" | "mini_playoff"; l: string }> =
  [
    { v: "casual", l: "Casual" },
    { v: "king_stay", l: "King Stay" },
    { v: "league", l: "League" },
    { v: "mini_playoff", l: "Mini Playoff" },
  ];

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? "rounded-xl border border-emerald-core bg-emerald-core/15 px-3 py-2 text-xs font-bold text-emerald-glow"
          : "rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-mist hover:text-pearl"
      }
    >
      {children}
    </button>
  );
}

function FormatView({ session, onBack }: { session: SessionLite; onBack: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const editFn = useServerFn(updateSessionFields);
  const sportFn = useServerFn(updateSessionSportSettings);
  const claimHostSpot = useServerFn(claimLineupSpot);
  const getExtras = useServerFn(getSessionEditableExtras);

  const extrasQ = useQuery({
    queryKey: ["session-manage-extras", session.id],
    queryFn: () => getExtras({ data: { session_id: session.id } }),
    staleTime: 10_000,
  });

  const extras = extrasQ.data as any;
  const sportName = session.sport_name ?? null;
  const isFootballish = sportName === "Football" || sportName === "Futsal";
  const formatOpts = sportName ? (PLAY_FORMAT_OPTIONS[sportName] ?? []) : [];

  // FR-011/FR-012: the lineup and group link saved now, read on open so the block never shows defaults.
  const getLineup = useServerFn(getSessionLineup);
  const getLink = useServerFn(getSessionPrivateLinks);
  const lineupQ = useQuery({
    queryKey: ["session-lineup", session.id],
    queryFn: () => getLineup({ data: { session_id: session.id } }),
    enabled: isFootballish,
    staleTime: 0,
  });
  const linkQ = useQuery({
    queryKey: ["session-whatsapp-link", session.id],
    queryFn: () => getLink({ data: { session_id: session.id } }),
    enabled: isFootballish,
    staleTime: 0,
  });
  const lineupLoaded = lineupQ.isFetchedAfterMount && linkQ.isFetchedAfterMount;
  const lineup = lineupQ.data?.lineup ?? null;
  const lineupBroken =
    lineupQ.isError || linkQ.isError || (lineupLoaded && (!lineup || linkQ.data?.ok !== true));
  const savedLineup: TeamsLineupDraft | undefined = lineup
    ? {
        enabled: lineup.enabled,
        teamCount: Math.min(4, Math.max(2, Number(lineup.teamCount))) as 2 | 3 | 4,
        formationName: lineup.formation || null,
        teamNames: lineup.teams.map((team) => team.name),
        whatsappUrl: linkQ.data?.ok === true ? (linkQ.data.whatsappUrl ?? "") : "",
        // The saved bench is position_limits.SUB; undefined keeps the derived default.
        benchPerTeam:
          typeof lineup.positionLimits?.SUB === "number" ? lineup.positionLimits.SUB : undefined,
      }
    : undefined;

  const [gameTemplate, setGameTemplate] = useState<
    null | "casual" | "king_stay" | "league" | "mini_playoff"
  >(null);
  const [playFormat, setPlayFormat] = useState<string | null>(null);
  const [minGames, setMinGames] = useState<number | null>(null);
  const [includeHost, setIncludeHost] = useState<boolean>(true);
  const [hostTeamIndex, setHostTeamIndex] = useState(0);
  const [hostSlotKey, setHostSlotKey] = useState<string | null>(null);
  const [sportSettings, setSportSettings] = useState<Record<string, any>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (extras && !hydrated) {
      setGameTemplate(extras.game_template ?? null);
      setPlayFormat(extras.play_format ?? null);
      setMinGames(extras.min_games_per_team ?? null);
      setIncludeHost(!!extras.include_host);
      setSportSettings(extras.sport_settings ?? {});
      setHydrated(true);
    }
  }, [extras, hydrated]);

  useEffect(() => {
    if (!lineupQ.isFetched || !lineup?.mySpot) return;
    setHostTeamIndex(lineup.mySpot.teamIndex);
    setHostSlotKey(lineup.mySpot.slot);
  }, [lineupQ.isFetched, lineup?.mySpot?.teamIndex, lineup?.mySpot?.slot]);

  const hostFormation = formationsFor(sportName, playFormat ?? lineup?.format).find((f) => f.name === lineup?.formation);
  const hostSeatSlots = hostSeatSlotOptions(hostFormation);
  const hostSeatMut = useMutation({
    mutationFn: async () => {
      if (!includeHost || !lineup?.enabled || !hostSlotKey) throw new Error(t("manage.format.seatNeedLineup"));
      if (extras?.include_host !== true) {
        await editFn({ data: { session_id: session.id, patch: { include_host: true } } });
      }
      const result = await claimHostSpot({ data: { session_id: session.id, team_index: hostTeamIndex, slot: hostSlotKey } });
      if (!result.ok) throw new Error(result.message);
      return result;
    },
    onSuccess: async () => {
      toast.success(t("manage.format.toastSeatSaved"));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["session-lineup", session.id] }),
        qc.invalidateQueries({ queryKey: ["session", session.id] }),
        qc.invalidateQueries({ queryKey: ["session-manage-extras", session.id] }),
      ]);
    },
    onError: (error: Error) => toast.error(t("manage.format.toastSeatFail"), { description: error.message || t("manage.format.seatTaken") }),
  });

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["session", session.id] }),
      qc.invalidateQueries({ queryKey: ["session-manage-extras", session.id] }),
      qc.invalidateQueries({ queryKey: ["host-dashboard", session.id] }),
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] }),
      invalidateSessionListCaches(qc),
    ]);
    await qc.refetchQueries({ queryKey: ["session-manage-extras", session.id] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const patch: Record<string, unknown> = {};
      if ((extras?.game_template ?? null) !== gameTemplate) patch.game_template = gameTemplate;
      if ((extras?.play_format ?? null) !== playFormat) patch.play_format = playFormat;
      if ((extras?.min_games_per_team ?? null) !== minGames) patch.min_games_per_team = minGames;
      if (!!extras?.include_host !== includeHost) patch.include_host = includeHost;

      let fieldChanges = 0;
      if (Object.keys(patch).length) {
        const res = await editFn({ data: { session_id: session.id, patch: patch as any } });
        fieldChanges = (res as any)?.changes ?? 0;
      }

      let sportChanged = false;
      if (JSON.stringify(extras?.sport_settings ?? {}) !== JSON.stringify(sportSettings)) {
        const res = await sportFn({
          data: { id: session.id, sport_settings: sportSettings as any },
        });
        sportChanged = !!(res as any)?.changed;
      }
      return { fieldChanges, sportChanged };
    },
    onSuccess: async (r) => {
      if (!r.fieldChanges && !r.sportChanged) {
        toast.message(t("manage.format.nothingToSave"));
      } else {
        toast.success(t("manage.format.toastUpdated"));
      }
      await invalidateAll();
    },
    onError: (e: any) => {
      console.error("[manage-session] format save error", e);
      toast.error(t("manage.format.toastFail"), { description: t("manage.cancel.toastFailDesc") });
    },
  });

  if (extrasQ.isLoading) {
    return (
      <div className="grid place-items-center py-12 text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (extrasQ.error) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
        {t("manage.format.loadFailed")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isFootballish && (
        <Field label={t("manage.format.playFormat")} hint={t("manage.format.playFormatHint")}>
          <div className="grid grid-cols-4 gap-1.5">
            {formatOpts.map((f) => (
              <Pill key={f} active={playFormat === f} onClick={() => setPlayFormat(f)}>
                {f}
              </Pill>
            ))}
          </div>
        </Field>
      )}

      {isFootballish &&
        (lineupBroken ? (
          <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <p>{t("manage.format.lineupFailed")}</p>
            <button
              type="button"
              onClick={() => {
                void lineupQ.refetch();
                void linkQ.refetch();
              }}
              className="min-h-11 rounded-xl border border-destructive/40 px-3 text-sm font-semibold text-destructive"
            >
              {t("manage.format.tryAgain")}
            </button>
          </div>
        ) : !lineupLoaded ? (
          <div role="status" className="grid place-items-center py-6 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span className="sr-only">{t("manage.format.lineupLoading")}</span>
          </div>
        ) : (
          <TeamsLineupStep
            sportName={sportName}
            playFormat={playFormat}
            capacity={session.capacity}
            saveSessionId={session.id}
            savedDraft={savedLineup}
          />
        ))}

      <Field label={t("manage.format.gameTemplate")} hint={t("manage.format.gameTemplateHint")}>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {GAME_TEMPLATES.map((g) => (
            <Pill
              key={g.v}
              active={gameTemplate === g.v}
              onClick={() => setGameTemplate(gameTemplate === g.v ? null : g.v)}
            >
              {t(`manage.format.template.${g.v}`)}
            </Pill>
          ))}
        </div>
      </Field>

      {gameTemplate && (
        <Field label={t("manage.format.minGames")} hint={t("manage.format.minGamesHint")}>
          <input
            type="number"
            min={1}
            max={50}
            step={1}
            inputMode="numeric"
            value={minGames ?? ""}
            placeholder="2"
            onChange={(e) => {
              const v = e.target.value;
              if (v === "") return setMinGames(null);
              const n = parseInt(v, 10);
              if (Number.isNaN(n)) return;
              setMinGames(Math.max(1, Math.min(50, n)));
            }}
            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl outline-none"
          />
        </Field>
      )}

      <Field
        label={t("manage.format.playerSetup")}
        hint={
          includeHost
            ? t("manage.format.hostCounts", { n: session.capacity })
            : t("manage.format.hostExcluded", { n: session.capacity + 1 })
        }
      >
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={includeHost} onClick={() => setIncludeHost(true)}>
            {t("manage.format.includeHost")}
          </Pill>
          <Pill active={!includeHost} onClick={() => setIncludeHost(false)}>
            {t("manage.format.excludeHost")}
          </Pill>
        </div>
      </Field>

      {isFootballish && includeHost && lineup?.enabled && (
        <div className="rounded-2xl border border-emerald-core/30 bg-emerald-core/[0.05] p-3" data-testid="host-position-editor">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-glow">{t("manage.format.seatTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-mist">{t("manage.format.seatBody", { n: session.capacity })}</p>
          <HostSeatPicker
            teamCount={lineup.teamCount}
            teamNames={lineup.teams.map((team) => team.name)}
            slots={hostSeatSlots}
            teamIndex={hostTeamIndex}
            slotKey={hostSlotKey}
            onChange={(next) => { setHostTeamIndex(next.teamIndex); setHostSlotKey(next.slotKey); }}
          />
          <button type="button" disabled={!hostSlotKey || hostSeatMut.isPending} onClick={() => hostSeatMut.mutate()} className="mt-3 min-h-11 w-full rounded-xl bg-emerald-core px-4 py-2 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-emerald-glow">
            {hostSeatMut.isPending ? t("manage.format.seatSaving") : t("manage.format.seatSave")}
          </button>
          {lineup.mySpot && <p className="mt-2 text-xs text-emerald-glow" role="status">{t("manage.format.seated", { team: lineup.teams.find((team) => team.index === lineup.mySpot?.teamIndex)?.name ?? t("manage.format.teamFallback"), slot: lineup.mySpot.slot })}</p>}
        </div>
      )}

      {sportName && (
        <div className="rounded-2xl border border-border bg-card/40 p-3">
          <SportSettingsPanel
            sportName={sportName}
            value={sportSettings}
            onChange={setSportSettings}
          />
        </div>
      )}

      <Actions onBack={onBack} onSave={() => saveMut.mutate()} saving={saveMut.isPending} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Community & Access editor — visibility, access, gender, photographer,      */
/* recurrence. Fee & currency remain in the Essentials editor (already        */
/* server-validated by updateSessionFields). Each save routes through a       */
/* server fn that writes a session_change_log audit row.                      */
/* -------------------------------------------------------------------------- */

function AccessView({
  session,
  onBack,
  onOpenHistory,
}: {
  session: SessionLite;
  onBack: () => void;
  onOpenHistory?: () => void;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const editFn = useServerFn(updateSessionFields);
  const privacyFn = useServerFn(updateSessionPrivacy);
  const accessFn = useServerFn(updateSessionAccess);
  const getExtras = useServerFn(getSessionEditableExtras);
  const getClubs = useServerFn(getHostPostableClubs);
  const setClubFn = useServerFn(updateSessionClub);
  const setPaymentQrFn = useServerFn(updateSessionPaymentQr);

  const extrasQ = useQuery({
    queryKey: ["session-manage-extras", session.id],
    queryFn: () => getExtras({ data: { session_id: session.id } }),
    staleTime: 10_000,
  });

  const clubsQ = useQuery({
    queryKey: ["host-postable-clubs"],
    queryFn: () => getClubs(),
    staleTime: 60_000,
  });

  const extras = extrasQ.data as any;
  const clubs = (clubsQ.data ?? []) as Array<{
    id: string;
    name: string;
    logo_url: string | null;
    role: string;
  }>;

  const [visibility, setVisibility] = useState<"public" | "private" | "club" | "unlisted">(
    "public",
  );
  const [access, setAccess] = useState<"open" | "private">("open");
  const [gender, setGender] = useState<"any" | "male" | "female">("any");
  const [photographer, setPhotographer] = useState(false);
  const [recurrence, setRecurrence] = useState<string>("");
  const [clubId, setClubId] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrVerified, setQrVerified] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrProgress, setQrProgress] = useState<number>(0);
  const [qrError, setQrError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedFields, setLastSavedFields] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const qrInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (extras && !hydrated) {
      setVisibility((extras.visibility ?? "public") as any);
      setAccess((extras.access ?? "open") as any);
      const g = (extras.gender ?? "any") as string;
      setGender((["male", "female"].includes(g) ? g : "any") as any);
      setPhotographer(!!extras.photographer);
      setRecurrence(extras.recurrence_rule ?? "");
      setClubId(extras.club_id ?? null);
      setQrUrl(extras.payment_qr_url ?? null);
      setQrVerified(!!extras.payment_qr_verified);
      setHydrated(true);
    }
  }, [extras, hydrated]);

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["session", session.id] }),
      qc.invalidateQueries({ queryKey: ["session-manage-extras", session.id] }),
      qc.invalidateQueries({ queryKey: ["host-dashboard", session.id] }),
      qc.invalidateQueries({ queryKey: ["session-change-history", session.id] }),
      qc.invalidateQueries({ queryKey: ["session-access-state", session.id] }),
      invalidateSessionListCaches(qc),
    ]);
    // Force fresh server truth into the editor so pills/inputs reflect
    // exactly what was persisted (including server-side normalisation).
    await qc.refetchQueries({ queryKey: ["session-manage-extras", session.id] });
    setHydrated(false);
  };

  const ACCEPTED_MIME = new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/heic",
    "image/heif",
    "image/webp",
  ]);
  const MAX_QR_BYTES = 5 * 1024 * 1024;
  // An upload that has not settled in a minute is not going to.
  const QR_UPLOAD_TIMEOUT_MS = 60_000;

  function humanizeError(e: any): string {
    const raw = String(e?.message ?? e ?? "").trim();
    console.error("[manage-session] humanizeError raw:", raw, e);
    if (!raw) return friendlyError(e).description;
    if (
      /row-level security|violates row-level|permission denied|not authorized|Forbidden/i.test(raw)
    ) {
      if (/club/i.test(raw))
        return t("manage.access.errClub");
      if (/manual-payments|payment_qr|storage/i.test(raw))
        return t("manage.access.errQr");
      return t("manage.access.errPerm");
    }
    // Only the following curated messages are safe to surface verbatim.
    if (/^only clubs you own or admin/i.test(raw)) return raw;
    if (/^currency .* not supported/i.test(raw)) return raw;
    if (/^Payment QR must be uploaded/i.test(raw)) return raw;
    // The two money rules from session-payment-rules. Without these the host is
    // blocked by a generic "something went wrong" and never learns that the fee
    // and the QR are the same setting.
    if (/^Add your DuitNow QR before charging/i.test(raw)) return raw;
    if (/^Removing the QR would leave paying players/i.test(raw)) return raw;
    if (/^Pick a club/i.test(raw)) return raw;
    if (/^Sign in required/i.test(raw)) return raw;
    if (/^Could not sign upload/i.test(raw)) return raw;
    // PATCH-23: removing the QR while paid packages exist is refused by the
    // server. The host needs the reason and the way forward, not a generic
    // sentence, and it has to render at the control that was pressed.
    if (/SPLIT_HALVES_QR_REMOVE_BLOCKED_BY_PACKAGES/.test(raw))
      return t("manage.access.errQrRemoveBlockedByPackages");
    // Anything else — hide raw DB/server text behind friendly copy.
    return friendlyError(e).description;
  }

  async function uploadQr(file: File) {
    setQrError(null);
    if (!ACCEPTED_MIME.has(file.type.toLowerCase())) {
      const msg = t("manage.access.errFileType", { type: file.type || t("manage.access.unknownType") });
      setQrError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      const msg = t("manage.access.errFileSize", { size: (file.size / (1024 * 1024)).toFixed(1) });
      setQrError(msg);
      toast.error(msg);
      return;
    }
    // Optimistic local preview via object URL so the user sees the new QR
    // immediately, before the round-trip to storage + server fn completes.
    const previewUrl = URL.createObjectURL(file);
    const previousUrl = qrUrl;
    setQrUrl(previewUrl);
    setQrVerified(false);
    setQrBusy(true);
    setQrProgress(10);
    try {
      const uid = await currentUserId();
      if (!uid) throw new Error("Sign in required");
      const ext = (file.name.split(".").pop() ?? "png").toLowerCase();
      const path = `${uid}/qr-${session.id}-${Date.now()}.${ext}`;
      setQrProgress(30);
      // A stalled upload never settles, so the catch below never runs: the host
      // sees the new QR on their own screen while the stored row still points at
      // the old one, and players keep getting the old payment image. Race it, so
      // a dead connection reverts the preview and says so instead of hanging.
      const up = await Promise.race([
        supabase.storage
          .from("manual-payments")
          .upload(path, file, { contentType: imageContentType(file), upsert: false }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Upload timed out. Check your connection and try again.")),
            QR_UPLOAD_TIMEOUT_MS,
          ),
        ),
      ]);
      if (up.error) throw up.error;
      setQrProgress(70);
      const { data: signed } = await supabase.storage
        .from("manual-payments")
        .createSignedUrl(path, 60 * 60 * 24 * 90);
      if (!signed?.signedUrl) throw new Error("Could not sign upload");
      setQrProgress(85);
      await setPaymentQrFn({
        data: {
          session_id: session.id,
          payment_qr_url: signed.signedUrl,
          payment_qr_verified: false,
        },
      });
      setQrProgress(100);
      URL.revokeObjectURL(previewUrl);
      setQrUrl(signed.signedUrl);
      setQrVerified(false);
      setLastSavedFields((prev) => Array.from(new Set([...prev, "payment_qr"])));
      toast.success(t("manage.access.toastQrUpdated"));
      await invalidateAll();
    } catch (e: any) {
      URL.revokeObjectURL(previewUrl);
      setQrUrl(previousUrl);
      const msg = humanizeError(e);
      setQrError(msg);
      toast.error(msg);
    } finally {
      setQrBusy(false);
      setTimeout(() => setQrProgress(0), 400);
      if (qrInputRef.current) qrInputRef.current.value = "";
    }
  }

  async function removeQr() {
    setQrError(null);
    setQrBusy(true);
    try {
      await setPaymentQrFn({
        data: { session_id: session.id, payment_qr_url: null, payment_qr_verified: false },
      });
      setQrUrl(null);
      setQrVerified(false);
      setLastSavedFields((prev) => Array.from(new Set([...prev, "payment_qr"])));
      toast.success(t("manage.access.toastQrRemoved"));
      await invalidateAll();
    } catch (e: any) {
      const msg = humanizeError(e);
      setQrError(msg);
      // PATCH-23: the blocked-removal refusal is already rendered where the
      // remove control sits; a toast on top of it would say the same thing
      // twice and pull the host's eye away from the packages they must clear.
      if (!/SPLIT_HALVES_QR_REMOVE_BLOCKED_BY_PACKAGES/.test(String(e?.message ?? e ?? ""))) {
        toast.error(msg);
      }
    } finally {
      setQrBusy(false);
    }
  }

  const saveMut = useMutation({
    mutationFn: async () => {
      const changed: string[] = [];
      // Visibility MUST persist before club_id — the RPC couples them, but
      // the club fn calls the same RPC with _set_visibility=false so order
      // is not strict; we still change visibility first for clarity.
      if ((extras?.visibility ?? "public") !== visibility) {
        await privacyFn({ data: { id: session.id, visibility } });
        changed.push("visibility");
      }
      // Club selection: only relevant when visibility=club. Ownership is
      // re-verified server-side in updateSessionClub.
      if (visibility === "club") {
        if (!clubId) throw new Error(t("manage.access.errPickClub"));
        if ((extras?.club_id ?? null) !== clubId) {
          await setClubFn({ data: { session_id: session.id, club_id: clubId } });
          changed.push("club");
        }
      } else if ((extras?.club_id ?? null) !== null) {
        // Clearing club_id when visibility is no longer "club".
        await setClubFn({ data: { session_id: session.id, club_id: null } });
        changed.push("club");
      }
      if ((extras?.access ?? "open") !== access) {
        await accessFn({ data: { session_id: session.id, access } });
        changed.push("access");
      }
      const patch: Record<string, unknown> = {};
      const patchFields: string[] = [];
      if ((extras?.gender ?? "any") !== gender) {
        patch.gender = gender;
        patchFields.push("gender");
      }
      if (!!extras?.photographer !== photographer) {
        patch.photographer = photographer;
        patchFields.push("photographer");
      }
      const curRec = extras?.recurrence_rule ?? "";
      const nextRec = recurrence.trim();
      if (curRec !== nextRec) {
        patch.recurrence_rule = nextRec === "" ? null : nextRec;
        patchFields.push("recurrence");
      }
      if (Object.keys(patch).length) {
        await editFn({ data: { session_id: session.id, patch: patch as any } });
        changed.push(...patchFields);
      }
      return { changed };
    },
    onMutate: () => setSaveError(null),
    onSuccess: async (r) => {
      if (!r.changed.length) toast.message(t("manage.format.nothingToSave"));
      else {
        toast.success(t("manage.access.toastUpdated"));
        setLastSavedFields(r.changed);
      }
      await invalidateAll();
    },
    onError: (e: any) => {
      const msg = humanizeError(e);
      setSaveError(msg);
      toast.error(msg);
    },
  });

  const FIELD_LABELS: Record<string, string> = {
    visibility: t("manage.access.visibility"),
    club: t("manage.access.field.club"),
    access: t("manage.access.field.access"),
    gender: t("manage.access.genderRule"),
    photographer: t("manage.access.photographer"),
    recurrence: t("manage.history.field.recurrence_rule"),
    payment_qr: t("manage.access.qr"),
  };

  if (extrasQ.isLoading) {
    return (
      <div className="grid place-items-center py-12 text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (extrasQ.error) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
        {t("manage.access.loadFailed")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {saveError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-[12px] text-destructive"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{saveError}</span>
        </div>
      )}
      {lastSavedFields.length > 0 && !saveMut.isPending && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-core/40 bg-emerald-core/10 p-2.5 text-[12px] text-emerald-glow">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">
              {t("manage.access.saved", { fields: lastSavedFields.map((f) => FIELD_LABELS[f] ?? f).join(" · ") })}
            </p>
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-glow underline underline-offset-2 hover:text-pearl"
              >
                <History className="h-3 w-3" /> {t("manage.access.viewHistory")}
              </button>
            )}
          </div>
        </div>
      )}
      <Field label={t("manage.access.visibility")} hint={t("manage.access.visibilityHint")}>
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={visibility === "public"} onClick={() => setVisibility("public")}>
            {t("manage.access.vis.public")}
          </Pill>
          <Pill active={visibility === "unlisted"} onClick={() => setVisibility("unlisted")}>
            {t("manage.access.vis.unlisted")}
          </Pill>
          <Pill active={visibility === "club"} onClick={() => setVisibility("club")}>
            {t("manage.access.vis.club")}
          </Pill>
          <Pill active={visibility === "private"} onClick={() => setVisibility("private")}>
            {t("manage.access.vis.private")}
          </Pill>
        </div>
      </Field>

      {visibility === "club" && (
        <Field label={t("manage.access.postToClub")} hint={t("manage.access.postToClubHint")}>
          {clubsQ.isLoading ? (
            <div className="rounded-xl border border-border bg-card p-3 text-xs text-mist">
              <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" />
              {t("manage.access.clubsLoading")}
            </div>
          ) : clubs.length === 0 ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {t("manage.access.noClubs")}
            </div>
          ) : (
            <div className="grid gap-1.5">
              {clubs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClubId(c.id)}
                  className={
                    clubId === c.id
                      ? "flex items-center gap-2 rounded-xl border border-emerald-core bg-emerald-core/15 px-3 py-2 text-left text-xs font-semibold text-emerald-glow"
                      : "flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-xs font-semibold text-mist hover:text-pearl"
                  }
                >
                  {c.logo_url ? (
                    <img src={c.logo_url} alt="" className="h-6 w-6 rounded-md object-cover" />
                  ) : (
                    <div className="grid h-6 w-6 place-items-center rounded-md bg-border/50 text-[10px] text-mist">
                      {c.name.slice(0, 1)}
                    </div>
                  )}
                  <span className="flex-1 truncate">{c.name}</span>
                  <span className="text-[10px] uppercase tracking-wide text-mist">{c.role}</span>
                </button>
              ))}
            </div>
          )}
        </Field>
      )}

      <Field
        label={t("manage.access.access")}
        hint={t("manage.access.accessHint")}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={access === "open"} onClick={() => setAccess("open")}>
            {t("manage.access.open")}
          </Pill>
          <Pill active={access === "private"} onClick={() => setAccess("private")}>
            {t("manage.access.privateApproval")}
          </Pill>
        </div>
      </Field>

      <Field label={t("manage.access.genderRule")} hint={t("manage.access.genderHint")}>
        <div className="grid grid-cols-3 gap-1.5">
          <Pill active={gender === "any"} onClick={() => setGender("any")}>
            {t("manage.access.mixed")}
          </Pill>
          <Pill active={gender === "male"} onClick={() => setGender("male")}>
            {t("manage.access.men")}
          </Pill>
          <Pill active={gender === "female"} onClick={() => setGender("female")}>
            {t("manage.access.women")}
          </Pill>
        </div>
      </Field>

      <Field
        label={t("manage.access.photographer")}
        hint={photographer ? t("manage.access.photographerYes") : t("manage.access.photographerNo")}
      >
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={photographer} onClick={() => setPhotographer(true)}>
            {t("manage.access.yes")}
          </Pill>
          <Pill active={!photographer} onClick={() => setPhotographer(false)}>
            {t("manage.access.no")}
          </Pill>
        </div>
      </Field>

      <Field
        label={t("manage.access.recurrence")}
        hint={t("manage.access.recurrenceHint")}
      >
        <Input
          value={recurrence}
          onChange={(e) => setRecurrence(e.target.value)}
          placeholder="FREQ=WEEKLY;BYDAY=…"
          maxLength={200}
        />
      </Field>

      <Field
        label={t("manage.access.qr")}
        hint={t("manage.access.qrHint")}
      >
        <input
          ref={qrInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg,image/heic,image/heif,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadQr(f);
          }}
        />
        {qrUrl ? (
          <div className="space-y-2">
            <div className="flex items-stretch gap-2 rounded-2xl border border-border bg-card p-2">
              <img
                src={qrUrl}
                alt={t("manage.access.qrAlt")}
                className={
                  qrBusy
                    ? "h-20 w-20 rounded-xl object-cover opacity-70"
                    : "h-20 w-20 rounded-xl object-cover"
                }
              />
              <div className="flex flex-1 flex-col justify-between py-1">
                {qrBusy ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-mist">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {qrProgress < 30 ? t("manage.access.qrValidating") : qrProgress < 85 ? t("manage.access.qrUploading") : t("manage.access.qrSaving")}
                  </p>
                ) : qrVerified ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-glow">
                    <ShieldCheck className="h-3.5 w-3.5" /> {t("manage.access.qrVerified")}
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 text-[11px] text-mist">
                    <QrCode className="h-3.5 w-3.5" /> {t("manage.access.qrUnverified")}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => qrInputRef.current?.click()}
                    disabled={qrBusy}
                    className="flex items-center gap-1 rounded-lg border border-border bg-card/60 px-2 py-1 text-[11px] font-semibold text-mist hover:text-pearl disabled:opacity-50"
                  >
                    {qrBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    {t("manage.access.qrReplace")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeQr()}
                    disabled={qrBusy}
                    className="flex items-center gap-1 rounded-lg border border-destructive/40 bg-destructive/10 px-2 py-1 text-[11px] font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                  >
                    <Trash className="h-3 w-3" />
                    {t("manage.access.qrRemove")}
                  </button>
                </div>
              </div>
            </div>
            {qrBusy && (
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-border/40"
                role="progressbar"
                aria-valuenow={qrProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-emerald-core transition-[width] duration-200 ease-out"
                  style={{ width: `${qrProgress}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => qrInputRef.current?.click()}
            disabled={qrBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/40 py-4 text-xs font-semibold text-mist hover:text-pearl disabled:opacity-50"
          >
            {qrBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {qrBusy ? t("manage.access.qrUploadingPct", { pct: qrProgress }) : t("manage.access.qrUpload")}
          </button>
        )}
        {qrError && (
          <p
            role="alert"
            className="mt-2 flex items-start gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{qrError}</span>
          </p>
        )}
        <p className="mt-1 text-[10px] text-mist">{t("manage.access.qrFormats")}</p>
      </Field>

      <p className="rounded-xl border border-border/60 bg-card/40 p-2.5 text-[11px] text-mist">
        {t("manage.access.feeNote")}
      </p>

      <Actions onBack={onBack} onSave={() => saveMut.mutate()} saving={saveMut.isPending} />
    </div>
  );
}
