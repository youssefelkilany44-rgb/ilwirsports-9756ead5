export function ReadyChecklist({ products, pendingCount }: { products: any[]; pendingCount: number }) {
  const total = products.length;
  const active = products.filter((p) => p.is_active).length;
  const missingDesc = products.filter((p) => !(p.description ?? "").trim()).length;
  const missingMedia = products.filter(
    (p) => !p.image_url && !p.video_url && !p.images?.length,
  ).length;
  const missingPrice = products.filter((p) => !p.price_cents || p.price_cents <= 0).length;

  const items: Array<{ ok: boolean; label: string; hint: string }> = [
    {
      ok: total > 0,
      label: `${total} product${total === 1 ? "" : "s"} in your catalogue`,
      hint: total === 0 ? "Add your first product to open the store." : "",
    },
    {
      ok: total > 0 && active === total,
      label: `${active} of ${total} live to shoppers`,
      hint: active < total ? `${total - active} still hidden — flip them on when ready.` : "",
    },
    {
      ok: missingDesc === 0 && total > 0,
      label:
        missingDesc === 0
          ? "Every product has a description"
          : `${missingDesc} missing a description`,
      hint: missingDesc > 0 ? "Shoppers skip cards without a short pitch." : "",
    },
    {
      ok: missingMedia === 0 && total > 0,
      label:
        missingMedia === 0
          ? "Every product has an image or video"
          : `${missingMedia} missing media`,
      hint: missingMedia > 0 ? "Add a photo or short video so the card looks premium." : "",
    },
    {
      ok: missingPrice === 0 && total > 0,
      label: missingPrice === 0 ? "Every product has a price" : `${missingPrice} missing a price`,
      hint:
        missingPrice > 0
          ? "Set a price before publishing — free items still need 0 confirmed."
          : "",
    },
    {
      ok: pendingCount === 0,
      label:
        pendingCount === 0
          ? "All SEO drafts are live"
          : `${pendingCount} SEO draft${pendingCount === 1 ? "" : "s"} waiting for review`,
      hint: pendingCount > 0 ? "Open Pending drafts to publish or discard them." : "",
    },
  ];
  const doneCount = items.filter((i) => i.ok).length;

  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-foreground">Ready checklist</h2>
          <p className="text-[11px] text-muted-foreground">
            Read-only summary of your catalogue — nothing here publishes anything.
          </p>
        </div>
        <div className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-foreground">
          {doneCount} / {items.length} looking good
        </div>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {items.map((it, i) => (
          <li
            key={i}
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              it.ok
                ? "border-border bg-emerald-500/5 text-foreground"
                : "border-amber-900/40 bg-amber-500/5 text-amber-100"
            }`}
          >
            <span
              aria-hidden
              className={`mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                it.ok ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="min-w-0">
              <span className="block">{it.label}</span>
              {it.hint && <span className="block text-[11px] text-muted-foreground">{it.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

