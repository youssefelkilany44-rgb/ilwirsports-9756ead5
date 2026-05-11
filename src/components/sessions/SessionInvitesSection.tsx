import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Trash2, Loader2, Plus, RefreshCw, Link2, User, Lock } from "lucide-react";
import { toast } from "sonner";
import {
  createSessionInvite,
  listSessionInvites,
  revokeSessionInvite,
} from "@/lib/sessions.functions";
import { evaluateInviteState } from "@/lib/session-access";

/**
 * Host-only invite manager surfaced inline on the session detail page.
 * Lists invited users (with avatar/name) and active link tokens, and lets
 * the host revoke or resend (re-issue) any invite. Mirrors the SQL gate so
 * the surfaced state is honest about expiry/revocation.
 */
export function SessionInvitesSection({
  sessionId,
  isHost = true,
}: {
  sessionId: string;
  /**
   * Defense-in-depth gate. Even though the route only mounts this section
   * for hosts, the component itself refuses to load or render invite data
   * when called with `isHost={false}` and surfaces an access-denied UI.
   */
  isHost?: boolean;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionInvites);
  const createFn = useServerFn(createSessionInvite);
  const revokeFn = useServerFn(revokeSessionInvite);

  const { data: invites = [], isLoading, refetch } = useQuery({
    queryKey: ["session-invites", sessionId],
    queryFn: () => listFn({ data: { session_id: sessionId } }),
    enabled: isHost,
  });

  const linkOrigin = useMemo(
    () => (typeof window !== "undefined" ? window.location.origin : ""),
    [],
  );

  async function newLink() {
    try {
      const inv: any = await createFn({
        data: { session_id: sessionId, mode: "link", expires_in_days: 14 },
      });
      const url = `${linkOrigin}/sessions/${sessionId}?invite=${inv.token}`;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Invite link copied");
      } catch {
        toast.success("Invite link created");
      }
      refetch();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function copyLink(token: string) {
    const url = `${linkOrigin}/sessions/${sessionId}?invite=${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy");
    }
  }

  async function revoke(id: string) {
    try {
      await revokeFn({ data: { id } });
      toast.success("Invite revoked");
      qc.invalidateQueries({ queryKey: ["session-invites", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  /**
   * "Resend" = revoke the previous invite and issue a fresh one of the same
   * shape, copying the new link to the clipboard. Keeps the trail of who was
   * invited while invalidating the previous token.
   */
  async function resend(inv: any) {
    try {
      await revokeFn({ data: { id: inv.id } });
      const fresh: any = await createFn({
        data: {
          session_id: sessionId,
          mode: inv.token ? "link" : "user",
          invited_user_id: inv.invited_user_id ?? undefined,
          expires_in_days: 14,
        },
      });
      if (fresh?.token) {
        const url = `${linkOrigin}/sessions/${sessionId}?invite=${fresh.token}`;
        try {
          await navigator.clipboard.writeText(url);
          toast.success("New link copied");
        } catch {
          toast.success("Invite re-issued");
        }
      } else {
        toast.success("Invite re-issued");
      }
      refetch();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  if (!isHost) {
    return (
      <section className="mt-6 px-5" data-testid="invites-access-denied">
        <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-400/5 p-3 text-rose-200">
          <Lock className="h-4 w-4" />
          <p className="text-[12px] font-semibold">
            Only the host can view or manage invites for this session.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-6 px-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          Invites ({(invites as any[]).length})
        </h3>
        <button
          onClick={newLink}
          className="flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-[11px] font-semibold text-emerald-glow hover:border-emerald-core/70"
        >
          <Plus className="h-3 w-3" /> New link
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-4 text-mist">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : (invites as any[]).length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-[11px] text-mist">
          No invites yet. Create a link to share privately.
        </p>
      ) : (
        <ul className="space-y-2">
          {(invites as any[]).map((inv: any) => {
            const state = evaluateInviteState(inv);
            const isLink = !!inv.token;
            const profile = inv.profiles;
            const stateClass =
              state === "active"
                ? "text-emerald-glow"
                : state === "expired"
                  ? "text-gold"
                  : "text-rose-300";
            return (
              <li
                key={inv.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
                    {isLink ? (
                      <Link2 className="h-3.5 w-3.5" />
                    ) : profile?.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile?.display_name ?? "Invited user"}
                        className="h-8 w-8 rounded-full object-cover"
                      />
                    ) : (
                      <User className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-pearl">
                      {isLink
                        ? `Link · ${String(inv.token).slice(0, 8)}…`
                        : (profile?.display_name ?? profile?.username ?? "Invited user")}
                    </p>
                    <p
                      className={`text-[10px] uppercase tracking-[0.18em] ${stateClass}`}
                    >
                      {state === "active"
                        ? `Used ${inv.used_count ?? 0}× · ${
                            inv.expires_at
                              ? `expires ${new Date(inv.expires_at).toLocaleDateString()}`
                              : "no expiry"
                          }`
                        : state}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {isLink && state === "active" && (
                    <button
                      onClick={() => copyLink(inv.token)}
                      className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-pearl"
                      aria-label="Copy link"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => resend(inv)}
                    className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-emerald-glow"
                    aria-label="Resend invite"
                    title="Resend (issue new token)"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  {state !== "revoked" && (
                    <button
                      onClick={() => revoke(inv.id)}
                      className="grid h-8 w-8 place-items-center rounded-full border border-rose-400/40 text-rose-300 hover:bg-rose-400/10"
                      aria-label="Revoke invite"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
