/**
 * The club's join queue.
 *
 * `joinClub` inserted a member row on tap and there was no middle state
 * between "anyone walks in" and "nobody gets in". A request-only club now has
 * a queue its owner and admins work through.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { decideJoinRequest, listClubJoinRequests } from "@/lib/club-join-requests.functions";

type JoinRequest = {
  id: string;
  user_id: string;
  message: string | null;
  created_at: string;
  profiles: { display_name: string | null; avatar_url: string | null } | null;
};

export function ClubJoinRequests({ clubId }: { clubId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listClubJoinRequests);
  const decideFn = useServerFn(decideJoinRequest);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const queue = useQuery({
    queryKey: ["club-join-requests", clubId],
    queryFn: () => listFn({ data: { clubId, status: "pending" } }),
  });

  const decide = useMutation({
    mutationFn: (v: { requestId: string; approve: boolean; reason?: string }) =>
      decideFn({ data: v }),
    onSuccess: (_r, v) => {
      setDecliningId(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["club-join-requests", clubId] });
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      toast.success(v.approve ? "Approved — they're in" : "Declined");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save that decision"),
  });

  const requests = (queue.data?.requests ?? []) as JoinRequest[];

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.22em] text-mist">
          <UserPlus className="h-3 w-3" /> Join requests
        </span>
        {requests.length > 0 && (
          <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[10px] font-bold text-gold">
            {requests.length}
          </span>
        )}
      </div>

      {queue.isLoading ? (
        <div className="grid place-items-center py-6">
          <Loader2 className="h-4 w-4 animate-spin text-mist" />
        </div>
      ) : requests.length === 0 ? (
        <p className="text-[12px] text-mist">Nobody waiting. New requests land here.</p>
      ) : (
        <ul className="space-y-2">
          {requests.map((r) => (
            <li key={r.id} className="rounded-xl border border-border/60 bg-background/30 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-pearl">
                    {r.profiles?.display_name ?? "Player"}
                  </p>
                  {r.message && <p className="mt-0.5 text-[12px] text-mist">“{r.message}”</p>}
                </div>
                {decliningId !== r.id && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      aria-label="Approve"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ requestId: r.id, approve: true })}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Decline"
                      disabled={decide.isPending}
                      onClick={() => setDecliningId(r.id)}
                      className="grid h-8 w-8 place-items-center rounded-lg border border-border text-destructive disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {decliningId === r.id && (
                <div className="mt-2 space-y-2">
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value.slice(0, 500))}
                    placeholder="Reason (optional) — they will see it"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13px] outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={decide.isPending}
                      onClick={() =>
                        decide.mutate({
                          requestId: r.id,
                          approve: false,
                          reason: reason.trim() || undefined,
                        })
                      }
                      className="flex-1 rounded-lg border border-destructive/40 bg-destructive/10 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-destructive disabled:opacity-50"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDecliningId(null);
                        setReason("");
                      }}
                      className="shrink-0 rounded-lg border border-border px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
