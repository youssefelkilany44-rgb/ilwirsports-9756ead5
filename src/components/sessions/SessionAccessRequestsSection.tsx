import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Check, X, Loader2, ShieldQuestion } from "lucide-react";
import { toast } from "sonner";
import {
  decideSessionAccessRequest,
  listSessionAccessRequests,
} from "@/lib/sessions.functions";

type Req = {
  id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  message: string | null;
  created_at: string;
  profiles?: {
    display_name?: string | null;
    username?: string | null;
    avatar_url?: string | null;
  } | null;
};

export function SessionAccessRequestsSection({
  sessionId,
}: {
  sessionId: string;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionAccessRequests);
  const decideFn = useServerFn(decideSessionAccessRequest);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["session-access-requests", sessionId],
    queryFn: () => listFn({ data: { session_id: sessionId } }),
  });

  const reqs = (data ?? []) as Req[];
  const pending = reqs.filter((r) => r.status === "pending");
  const decided = reqs.filter((r) => r.status !== "pending");

  async function decide(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    try {
      await decideFn({ data: { request_id: id, decision } });
      toast.success(decision === "approved" ? "Approved" : "Rejected");
      qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      toast.error(e.message ?? "Could not update request");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="mt-6 px-5" data-testid="access-requests-section">
      <div className="mb-3 flex items-center gap-2">
        <ShieldQuestion className="h-3.5 w-3.5 text-emerald-glow" />
        <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          Access requests {pending.length > 0 && `(${pending.length})`}
        </h3>
      </div>
      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-mist">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : reqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 px-4 py-3 text-[12px] text-mist">
          No access requests yet.
        </div>
      ) : (
        <ul className="space-y-2">
          {[...pending, ...decided].map((r) => {
            const name =
              r.profiles?.display_name ?? r.profiles?.username ?? "Player";
            const initial = name[0]?.toUpperCase() ?? "?";
            return (
              <li
                key={r.id}
                data-testid="access-request-row"
                className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5"
              >
                <div className="grid h-9 w-9 place-items-center rounded-full bg-emerald-core/15 text-[12px] font-bold text-emerald-glow">
                  {r.profiles?.avatar_url ? (
                    <img
                      src={r.profiles.avatar_url}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  ) : (
                    initial
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-semibold text-pearl">
                    {name}
                  </p>
                  {r.message && (
                    <p className="truncate text-[11px] text-mist">
                      “{r.message}”
                    </p>
                  )}
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    {r.status}
                  </p>
                </div>
                {r.status === "pending" ? (
                  <div className="flex gap-1.5">
                    <button
                      data-testid="reject-request"
                      onClick={() => decide(r.id, "rejected")}
                      disabled={busyId === r.id}
                      className="grid h-8 w-8 place-items-center rounded-full border border-border text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                      aria-label="Reject"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <button
                      data-testid="approve-request"
                      onClick={() => decide(r.id, "approved")}
                      disabled={busyId === r.id}
                      className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/20 text-emerald-glow transition hover:bg-emerald-core/30 disabled:opacity-50"
                      aria-label="Approve"
                    >
                      {busyId === r.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                ) : (
                  <span
                    className={
                      r.status === "approved"
                        ? "rounded-full bg-emerald-core/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow"
                        : "rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist"
                    }
                  >
                    {r.status}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
