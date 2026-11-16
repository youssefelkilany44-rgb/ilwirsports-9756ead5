/**
 * FriendRequestsCard — surfaces incoming pending friend requests with
 * one-tap accept / decline.
 *
 * Mounted at top of /notifications. Stays out of the way when empty.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, X, UserPlus2 } from "lucide-react";
import { toast } from "sonner";
import { listIncomingFriendRequests, type FriendRequestRow } from "@/lib/social-extras.functions";
import { respondFriend } from "@/lib/social.functions";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";
import { useUserId } from "@/hooks/use-user-id";
import { peopleSuggestionsQueryKey } from "@/lib/people-suggestions-cache";
import { readForSessionActor as readForActor } from "@/lib/session-query-actor";

export function FriendRequestsCard() {
  const uid = useUserId();
  const requestsKey = ["friend-requests-incoming", uid] as const;
  const qc = useQueryClient();
  const listFn = useServerFn(listIncomingFriendRequests);
  const respondFn = useServerFn(respondFriend);
  const openPlayer = useOpenPlayer();

  // Runtime contract (RT-03): the server fn types Promise<FriendRequestRow[]>
  // and throws on failure, but the client transport may still resolve an
  // error-shaped / non-array value (middleware 401 payload, envelope change).
  // A truthy non-array here used to crash on rows.length / rows.map for
  // anonymous + expired-auth visitors. Coerce: only a real array renders.
  // All other states (loading, empty, unauthorized, transient error) collapse
  // to null — this card stays out of the way; the notifications list itself
  // owns error display.
  const { data: rowsRaw } = useQuery<unknown>({
    queryKey: requestsKey,
    queryFn: () => readForActor(uid ?? null, () => listFn()),
    enabled: !!uid,
    staleTime: 30_000,
  });
  const rows = Array.isArray(rowsRaw) ? (rowsRaw as FriendRequestRow[]) : [];

  const respondMut = useMutation({
    mutationFn: (vars: { userId: string; accept: boolean }) => readForActor(uid ?? null, () => respondFn({ data: vars })),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: requestsKey });
      const prev = qc.getQueryData<FriendRequestRow[]>(requestsKey);
      qc.setQueryData<FriendRequestRow[]>(requestsKey, (old) =>
        (old ?? []).filter((r) => r.user_id !== vars.userId),
      );
      return { prev, key: requestsKey, uid };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(ctx.key, ctx.prev);
      toast.error("Couldn't update request");
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.accept ? "Friend added" : "Request declined");
      qc.invalidateQueries({ queryKey: ["player-quick"] });
      if (uid) void qc.invalidateQueries({ queryKey: peopleSuggestionsQueryKey(uid) });
    },
    onSettled: (_data, _error, _vars, ctx) => {
      if (!ctx) return;
      void qc.invalidateQueries({ queryKey: ctx.key });
      void qc.invalidateQueries({ queryKey: ["chats-unread", ctx.uid] });
    },
  });

  if (!rows || rows.length === 0) return null;

  return (
    <section
      aria-label="Friend requests"
      className="mx-3 mt-3 rounded-3xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 via-black/30 to-black/40 p-3"
    >
      <header className="flex items-center justify-between px-1 pb-2">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
            <UserPlus2 className="h-3.5 w-3.5" />
          </span>
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-emerald-100">
            Friend requests
          </p>
        </div>
        <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
          {rows.length}
        </span>
      </header>

      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.request_id}
            className="flex items-center gap-3 rounded-2xl bg-black/30 px-2 py-2"
          >
            <PlayerChip
              slot="avatar"
              size="md"
              userId={r.user_id}
              avatarUrl={r.avatar_url}
              displayName={r.display_name}
              tier={r.display_tier}
            />
            <button
              type="button"
              onClick={() => openPlayer(r.user_id)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-[14px]">
                <PlayerChip
                  slot="name"
                  size="sm"
                  userId={r.user_id}
                  displayName={r.display_name ?? r.username ?? "Player"}
                  tier={r.display_tier}
                  verified={r.is_verified}
                  noOpen
                />
              </p>
              <p className="truncate text-[11px] text-emerald-300/60">
                {r.username ? `@${r.username}` : "wants to connect"}
              </p>
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => respondMut.mutate({ userId: r.user_id, accept: false })}
                aria-label={`Decline friend request from ${r.display_name ?? r.username ?? "player"}`}
                disabled={respondMut.isPending}
                className="grid h-11 w-11 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-mist hover:text-rose-300 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => respondMut.mutate({ userId: r.user_id, accept: true })}
                aria-label={`Accept friend request from ${r.display_name ?? r.username ?? "player"}`}
                disabled={respondMut.isPending}
                className="grid h-11 min-w-11 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-500 px-3 text-onyx shadow-emerald-soft disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
