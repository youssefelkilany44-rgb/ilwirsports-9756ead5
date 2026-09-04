import React, { useState } from "react";
import { Send } from "lucide-react";

export function OrderNotes({
  notes,
  onAdd,
  pending,
}: {
  notes: any[];
  onAdd: (body: string, isInternal: boolean) => void;
  pending: boolean;
}) {
  const [body, setBody] = useState("");
  const [isInternal, setIsInternal] = useState(true);

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Add a note…"
          rows={3}
          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-emerald-500/50"
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="rounded border-border bg-card"
            />
            Internal only
          </label>
          <button
            onClick={() => {
              if (body.trim()) {
                onAdd(body.trim(), isInternal);
                setBody("");
              }
            }}
            disabled={!body.trim() || pending}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[10px] uppercase tracking-widest text-foreground ring-1 ring-emerald-400/30 disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
            Add Note
          </button>
        </div>
      </div>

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
                  {n.is_internal && " · internal"}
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
