
function FaqEditor({ faq, onChange }: { faq: FaqItem[]; onChange: (f: FaqItem[]) => void }) {
  const update = (i: number, patch: Partial<FaqItem>) =>
    onChange(faq.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase text-muted-foreground">FAQ ({faq.length})</span>
        <button type="button" onClick={() => onChange([...faq, { q: "", a: "" }])}
          className="rounded-md border border-border px-2 py-1 text-xs">+ Add Q&A</button>
      </div>
      {faq.map((item, i) => (
        <div key={i} className="space-y-1 rounded-md bg-card/40 p-2">
          <input className="input w-full" placeholder="Question"
            value={item.q} onChange={(e) => update(i, { q: e.target.value })} />
          <textarea className="input w-full" rows={2} placeholder="Answer"
            value={item.a} onChange={(e) => update(i, { a: e.target.value })} />
          <button type="button" onClick={() => onChange(faq.filter((_, idx) => idx !== i))}
            className="text-xs text-rose-300 hover:underline">Remove</button>
        </div>
      ))}
    </div>
  );
}
