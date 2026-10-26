/**
 * SB-C: host-only co-host grant/revoke section for the session settings screen.
 *
 * Co-hosts can check in players with the attendance scanner. That is the only
 * ability this section describes, so no other co-host power appears in copy.
 * Grant picks from joined/attended players; revoke always asks first. The
 * server fns enforce host-only and audit every change, so a non-host gets a
 * visible refusal rather than an empty panel.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, UserMinus, UserPlus, ShieldAlert, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { listSessionCoHosts, type SessionCoHostPerson } from "@/lib/session-cohosts.functions";
import { grantSessionCoHost, revokeSessionCoHost } from "@/lib/sessions.functions";

const QUERY_KEY = "session-cohosts";

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return "";
}

function isRefusal(message: string) {
  return message.includes("FORBIDDEN");
}

function PersonRow({
  person,
  anonymousLabel,
  children,
}: {
  person: SessionCoHostPerson;
  anonymousLabel: string;
  children: React.ReactNode;
}) {
  const name = person.display_name?.trim() || anonymousLabel;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5">
      <PlayerChip
        slot="avatar"
        size="md"
        userId={person.user_id}
        avatarUrl={person.avatar_url ?? undefined}
        displayName={name}
      />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-pearl">{name}</p>
      {children}
    </li>
  );
}

export function CoHostSection({ sessionId, isHost }: { sessionId: string; isHost: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionCoHosts);
  const grantFn = useServerFn(grantSessionCoHost);
  const revokeFn = useServerFn(revokeSessionCoHost);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const query = useQuery({
    queryKey: [QUERY_KEY, sessionId],
    enabled: isHost,
    queryFn: () => listFn({ data: { sessionId } }),
    retry: false,
  });

  if (!isHost) return null;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [QUERY_KEY, sessionId] });
    qc.invalidateQueries({ queryKey: ["session", sessionId] });
  };

  async function onGrant(targetUserId: string) {
    setBusyId(targetUserId);
    try {
      await grantFn({ data: { sessionId, targetUserId } });
      setAnnounce(t("sessions.coHosts.addedAnnounce"));
      toast.success(t("sessions.coHosts.addedAnnounce"));
      refresh();
    } catch (e: unknown) {
      const msg = isRefusal(errorMessage(e))
        ? t("sessions.coHosts.refused")
        : t("sessions.coHosts.failed");
      setAnnounce(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  async function onRevoke(targetUserId: string) {
    setBusyId(targetUserId);
    try {
      await revokeFn({ data: { sessionId, targetUserId } });
      setConfirmId(null);
      setAnnounce(t("sessions.coHosts.removedAnnounce"));
      toast.success(t("sessions.coHosts.removedAnnounce"));
      refresh();
    } catch (e: unknown) {
      const msg = isRefusal(errorMessage(e))
        ? t("sessions.coHosts.refused")
        : t("sessions.coHosts.failed");
      setAnnounce(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  const anonymous = t("sessions.coHosts.anonymous");
  const coHosts = query.data?.coHosts ?? [];
  const candidates = query.data?.candidates ?? [];

  return (
    <section
      aria-labelledby="cohost-heading"
      className="mt-6 space-y-4 rounded-3xl border border-border bg-card/60 p-4"
    >
      <header className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {t("sessions.coHosts.eyebrow")}
        </p>
        <h2 id="cohost-heading" className="font-display text-base font-bold text-pearl">
          {t("sessions.coHosts.title")}
        </h2>
        <p className="text-[12px] text-mist">{t("sessions.coHosts.intro")}</p>
      </header>

      {/* Live region: results of grant/revoke, read by screen readers. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>

      {query.isLoading ? (
        <div
          className="flex h-24 items-center justify-center gap-2 text-mist"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />
          <span className="text-[12px]">{t("sessions.coHosts.loading")}</span>
        </div>
      ) : query.isError ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-start gap-2 text-pearl">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {isRefusal((query.error as Error)?.message ?? "")
                  ? t("sessions.coHosts.refused")
                  : t("sessions.coHosts.errorTitle")}
              </p>
              {!isRefusal((query.error as Error)?.message ?? "") && (
                <p className="text-[12px] text-mist">{t("sessions.coHosts.errorBody")}</p>
              )}
            </div>
          </div>
          {!isRefusal((query.error as Error)?.message ?? "") && (
            <button
              type="button"
              onClick={() => query.refetch()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t("sessions.coHosts.retry")}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-mist" aria-live="polite">
              {t("sessions.coHosts.count", { count: coHosts.length })}
            </p>
            {coHosts.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-3 text-[12px] text-mist">
                {t("sessions.coHosts.empty")}
              </p>
            ) : (
              <ul className="space-y-2">
                {coHosts.map((p) => (
                  <PersonRow key={p.user_id} person={p} anonymousLabel={anonymous}>
                    {confirmId === p.user_id ? (
                      <div className="flex flex-col items-end gap-2">
                        <p className="max-w-[12rem] text-right text-[11px] font-semibold text-pearl">
                          {t("sessions.coHosts.revokeConfirmTitle")}
                        </p>
                        <p className="max-w-[12rem] text-right text-[11px] text-mist">
                          {t("sessions.coHosts.revokeConfirmBody")}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            disabled={busyId === p.user_id}
                            className="min-h-[44px] rounded-xl border border-border px-3 text-[12px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                          >
                            {t("sessions.coHosts.cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={() => onRevoke(p.user_id)}
                            disabled={busyId === p.user_id}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-crimson/20 px-3 text-[12px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60"
                          >
                            {busyId === p.user_id ? (
                              <>
                                <Loader2
                                  className="h-3.5 w-3.5 motion-safe:animate-spin"
                                  aria-hidden="true"
                                />
                                {t("sessions.coHosts.removing")}
                              </>
                            ) : (
                              t("sessions.coHosts.revokeConfirm")
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmId(p.user_id)}
                        disabled={busyId !== null}
                        aria-label={`${t("sessions.coHosts.revoke")}: ${p.display_name?.trim() || anonymous}`}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-[12px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60"
                      >
                        <UserMinus className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">{t("sessions.coHosts.revoke")}</span>
                      </button>
                    )}
                  </PersonRow>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-[12px] font-semibold text-pearl">
              {t("sessions.coHosts.pickerTitle")}
            </h3>
            {candidates.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-3 text-[12px] text-mist">
                {t("sessions.coHosts.pickerEmpty")}
              </p>
            ) : (
              <ul className="space-y-2">
                {candidates.map((p) => (
                  <PersonRow key={p.user_id} person={p} anonymousLabel={anonymous}>
                    <button
                      type="button"
                      onClick={() => onGrant(p.user_id)}
                      disabled={busyId !== null}
                      aria-label={`${t("sessions.coHosts.add")}: ${p.display_name?.trim() || anonymous}`}
                      className={cn(
                        "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-glow/40 px-3 text-[12px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow disabled:opacity-60",
                      )}
                    >
                      {busyId === p.user_id ? (
                        <>
                          <Loader2
                            className="h-3.5 w-3.5 motion-safe:animate-spin"
                            aria-hidden="true"
                          />
                          {t("sessions.coHosts.adding")}
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">{t("sessions.coHosts.add")}</span>
                        </>
                      )}
                    </button>
                  </PersonRow>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
