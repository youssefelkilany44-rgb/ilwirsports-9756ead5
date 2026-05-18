import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, UserPlus, AlertTriangle } from "lucide-react";
import { listInviteJoins } from "@/lib/sessions.functions";

function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export function InviteJoinTimeline({
  inviteId,
  usedCount,
  sessionTitle,
  mood,
}: {
  inviteId: string;
  usedCount: number;
  sessionTitle?: string | null;
  mood?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const listFn = useServerFn(listInviteJoins);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["invite-joins", inviteId],
    queryFn: () => listFn({ data: { invite_id: inviteId } }),
    enabled: open,
    staleTime: 30_000,
  });

  if (usedCount === 0) return null;

  return (
    <div className="mt-2 rounded-xl border border-emerald-core/15 bg-black/20">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/5"
      >
        <span className="flex items-center gap-1.5">
          <UserPlus className="h-3 w-3" />
          {usedCount} join{usedCount === 1 ? "" : "s"} timeline
        </span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <div className="border-t border-emerald-core/10 px-3 py-2">
          {isLoading ? (
            <div className="flex items-center justify-center py-3 text-mist">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
          ) : isError ? (
            <div className="flex items-center gap-2 py-2 text-[10px] text-rose-200">
              <AlertTriangle className="h-3 w-3" />
              <span>Couldn't load timeline.</span>
              <button
                onClick={() => refetch()}
                className="ml-auto rounded-full border border-emerald-core/40 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-emerald-glow"
              >
                Retry
              </button>
            </div>
          ) : !data || data.length === 0 ? (
            <p className="py-2 text-center text-[10px] text-mist">
              No join records yet.
            </p>
          ) : (
            <ol className="space-y-1.5">
              {data.map((j: any, i: number) => {
                const name =
                  j.profile?.display_name ||
                  j.profile?.username ||
                  "A player";
                const ctxTitle = j.session?.title ?? sessionTitle ?? null;
                return (
                  <li
                    key={j.id}
                    className="flex items-start gap-2 text-[11px] text-pearl/90"
                  >
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-glow" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">
                        <span className="font-semibold">{name}</span>{" "}
                        <span className="text-mist">joined</span>
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[9px] uppercase tracking-[0.16em] text-mist">
                        <span>{timeAgo(j.joined_at)}</span>
                        {ctxTitle && (
                          <>
                            <span>·</span>
                            <span className="truncate text-pearl/70">
                              {ctxTitle}
                            </span>
                          </>
                        )}
                        {mood && (
                          <>
                            <span>·</span>
                            <span className="rounded-full border border-emerald-core/30 bg-emerald-core/10 px-1.5 py-0.5 text-emerald-glow">
                              {mood}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {i === 0 && (
                      <span className="rounded-full border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-gold">
                        latest
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
