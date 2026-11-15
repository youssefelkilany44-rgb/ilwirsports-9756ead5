import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getRecapXpActivity } from "@/lib/session-recap-activity.functions";

export function RecapXpActivity({sessionId}:{sessionId:string}){
  const load=useServerFn(getRecapXpActivity);
  const q=useQuery({queryKey:["recap-xp-activity",sessionId],queryFn:()=>load({data:{session_id:sessionId}})});
  return <section aria-label="Session XP activity" data-testid="recap-xp-activity" className="rounded-3xl border border-emerald-core/30 bg-card/60 p-5">
    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">Session XP activity</p>
    {q.isPending?<p className="mt-3 text-sm text-mist">Loading verified ledger totals…</p>
    :q.isError?<p role="alert" className="mt-3 text-sm text-mist">XP ledger unavailable. Totals are not assumed to be zero.</p>
    :<>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="text-base font-bold text-pearl">{q.data.events.reduce((sum,x)=>sum+x.count,0)} XP events</h3>
        <p className="text-xl font-bold text-gold" data-testid="recap-total-earned-xp">{q.data.totalXp>=0?"+":""}{q.data.totalXp} XP</p>
      </div>
      {q.data.events.length===0?<p className="mt-2 text-sm text-mist">No session-linked XP ledger entries yet.</p>
      :<ul className="mt-3 space-y-2">{q.data.events.map(x=><li key={x.reason} className="flex items-start justify-between gap-2 text-sm text-pearl">
        <span>{x.reason} <span className="text-mist">· {x.count} event{x.count===1?"":"s"}</span></span>
        <span className="shrink-0 tabular-nums font-semibold text-gold">{x.xp>=0?"+":""}{x.xp}</span>
      </li>)}</ul>}
      <p className="mt-3 text-xs leading-5 text-mist">Ledger events are separate from official MVP honours. Joining and submitting feedback do not by themselves prove QR attendance or a verified public review. No individual identities are shown.</p>
    </>}
  </section>;
}
