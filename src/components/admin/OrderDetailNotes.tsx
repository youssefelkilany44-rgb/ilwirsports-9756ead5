import React, { useRef, useState } from "react";
import { Send } from "lucide-react";

export function OrderNotes({
  notes,
  onAdd,
  pending,
}: {
  notes: any[];
  onAdd: (body: string, isInternal: boolean, operationId: string) => Promise<unknown>;
  pending: boolean;
}) {
  const [body, setBody] = useState("");
  const [isInternal, setIsInternal] = useState(true);
  const [failed,setFailed]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const attempt=useRef<{body:string;internal:boolean;id:string}|null>(null);
  const inFlight=useRef(false);
  async function submit(){
    if(inFlight.current||pending||!body.trim())return;
    inFlight.current=true;setSubmitting(true);setFailed(false);
    const value=body.trim();
    if(!attempt.current||attempt.current.body!==value||attempt.current.internal!==isInternal)attempt.current={body:value,internal:isInternal,id:crypto.randomUUID()};
    try{await onAdd(value,isInternal,attempt.current.id);setBody("");setIsInternal(true);attempt.current=null;}
    catch{setFailed(true);}
    finally{inFlight.current=false;setSubmitting(false);}
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Internal notes are for authorized staff only, such as packing instructions or follow-up reminders. They are not visible to the customer. To share an order update, uncheck Internal only.</p>
      <div className="space-y-2">
        <textarea
          value={body}
          onChange={(e) => {setBody(e.target.value);setFailed(false);}}
          maxLength={2000}
          disabled={pending||submitting||failed}
          aria-label="Order note"
          placeholder="Add a note..."
          rows={3}
          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-emerald-500/50"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-11 items-center gap-2 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => {setIsInternal(e.target.checked);setFailed(false);}}
              disabled={pending||submitting||failed}
              className="rounded border-border bg-card"
            />
            Internal only
          </label>
          <button
            type="button"
            onClick={()=>void submit()}
            disabled={!body.trim() || pending || submitting}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
            {isInternal?"Add internal note":"Add customer-visible note"}
          </button>
        </div>
      </div>

      {failed&&<p role="alert" className="text-xs text-rose-300">Note outcome unverified. Your exact draft and operation ID are retained. Retry this note before creating another.</p>}
      {!isInternal&&<p className="text-xs text-muted-foreground">The order owner can read this note. No notification is sent.</p>}
      {notes.length === 0 ? (
        <p className="text-xs text-muted-foreground">No notes yet.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n: any) => (
            <li
              key={n.id}
              className="rounded-lg bg-emerald-500/5 p-3 text-xs text-foreground/80"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-muted-foreground">{n.author_name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(n.created_at).toLocaleString()}
                  {n.is_internal === true ? " · Staff only" : n.is_internal === false ? " · Customer-visible" : " · Visibility unverified"}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
