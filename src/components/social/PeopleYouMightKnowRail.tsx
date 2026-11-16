/**
 * PeopleYouMightKnowRail — horizontal carousel of suggested connections
 * driven by mutual context (friends-of-friends, shared clubs, sessions).
 *
 * Lives at the top of the Chats tab when there are 1+ suggestions.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { UserPlus2, Check } from "lucide-react";
import { toast } from "sonner";
import { suggestPeopleYouMightKnow, type SuggestedPerson } from "@/lib/social-extras.functions";
import { withAuthFallbackArray, userMessage } from "@/lib/query-client";
import { requestFriend } from "@/lib/social.functions";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { TierName } from "@/components/identity/TierName";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";
import { useState } from "react";
import { useUserId } from "@/hooks/use-user-id";
import { readForSessionActor as readForActor } from "@/lib/session-query-actor";
import { peopleSuggestionsQueryKey } from "@/lib/people-suggestions-cache";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export function PeopleYouMightKnowRail() {
  const uid = useUserId();
  // On account switch, unmount the prior member's private rail and local
  // requested/dismissed flags; no cached or in-flight results may appear
  // under a different identity.
  if (!uid) return null;
  return <PeopleYouMightKnowForUser key={uid} uid={uid} />;
}

function PeopleYouMightKnowForUser({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const fetchSuggested = useServerFn(suggestPeopleYouMightKnow);
  const requestFn = useServerFn(requestFriend);
  const openPlayer = useOpenPlayer();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, "pending" | "accepted">>({});

  const { data: people } = useQuery<SuggestedPerson[]>({
    queryKey: peopleSuggestionsQueryKey(uid),
    // Auth-gated server fns can RESOLVE (not reject) with a non-array error
    // payload for guests / lapsed sessions after a 401 — the wrapper coerces
    // that to [] so the failure never becomes render data.
    queryFn: withAuthFallbackArray(() => readForActor(uid, () => fetchSuggested())),
    staleTime: 5 * 60_000,
  });

  const reqMut = useMutation({
    mutationFn: async (userId: string) => {
      const result = await readForActor(uid, () => requestFn({ data: { userId } }));
      if (result?.status !== "pending" && result?.status !== "accepted") {
        throw new Error("Friend request could not be confirmed");
      }
      return result;
    },
    onSuccess: (result, userId) => {
      // The server type also includes blocked/unknown states; only a proved
      // successful pending/accepted outcome can update visible social state.
      const status = result.status;
      if (status !== "pending" && status !== "accepted") return;
      setOutcomes((prev) => ({ ...prev, [userId]: status }));
      toast.success(status === "accepted" ? "Connected" : "Request sent");
      qc.invalidateQueries({ queryKey: ["player-quick", userId] });
      qc.invalidateQueries({ queryKey: peopleSuggestionsQueryKey(uid) });
    },
    onError: (e: unknown) => toast.error(userMessage(e, "Couldn't send friend request")),
  });

  // Second layer: whatever the query yields (error payload, junk, undefined
  // while loading) is narrowed here, so render can never call .filter on a
  // non-array. Guests / failures resolve to the empty state (rail hidden).
  const list = Array.isArray(people) ? people : [];
  const visible = list.filter((p) => !dismissed.has(p.user_id));
  if (!visible.length) return null;

  return (
    <section aria-label="People you might know" className="mb-3 mt-1">
      <header className="flex items-center justify-between px-4 pb-2">
        <div className="flex items-center gap-2">
          <DiamondIcon className="h-3.5 w-3.5 text-[var(--gold)]" />
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-pearl">
            People you might know
          </p>
        </div>
      </header>
      <div className="flex gap-2.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visible.map((p) => {
          const outcome = outcomes[p.user_id];
          const isRequested = !!outcome;
          return (
            <article
              key={p.user_id}
              className="relative w-[148px] shrink-0 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-center"
            >
              <button
                type="button"
                aria-label={`Dismiss suggestion for ${p.display_name ?? p.username ?? "player"}`}
                onClick={() => setDismissed((prev) => new Set(prev).add(p.user_id))}
                className="tap-44 absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/40 text-[10px] text-mist hover:text-pearl"
              >
                ×
              </button>
              <button type="button" onClick={() => openPlayer(p.user_id)} aria-label={`Open ${p.display_name ?? p.username ?? "player"} profile`} className="mx-auto block">
                <PlayerAvatar
                  userId={p.user_id}
                  avatarUrl={p.avatar_url}
                  displayName={p.display_name}
                  size={56}
                  lastSeenAt={p.last_seen_at}
                  noOpen
                />
              </button>
              <p className="mt-2 truncate text-[12.5px]">
                <TierName
                  name={p.display_name ?? p.username ?? "Player"}
                  tier={p.display_tier}
                  fallbackColor="text-pearl"
                />
              </p>
              <p className="mt-0.5 line-clamp-2 min-h-[28px] text-[10.5px] leading-tight text-mist">
                {p.reason}
              </p>
              <button
                type="button"
                disabled={isRequested || reqMut.isPending}
                aria-label={outcome === "accepted" ? `Connected with ${p.display_name ?? p.username ?? "player"}` : outcome === "pending" ? `Friend request sent to ${p.display_name ?? p.username ?? "player"}` : `Send friend request to ${p.display_name ?? p.username ?? "player"}`}
                onClick={() => reqMut.mutate(p.user_id)}
                className={
                  "mt-2 inline-flex h-11 w-full items-center justify-center gap-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.12em] transition " +
                  (isRequested
                    ? "bg-emerald-core/15 text-emerald-glow"
                    : "bg-gradient-to-r from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx hover:opacity-90 disabled:opacity-60")
                }
              >
                {isRequested ? (
                  <>
                    <Check className="h-3 w-3" /> {outcome === "accepted" ? "Connected" : "Sent"}
                  </>
                ) : (
                  <>
                    <UserPlus2 className="h-3 w-3" /> Connect
                  </>
                )}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
