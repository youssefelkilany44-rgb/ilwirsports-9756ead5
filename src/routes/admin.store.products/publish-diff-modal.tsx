import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

/** Confirmation modal shown before Publish. Renders live-vs-draft diffs for
 *  FAQ and pillars so the admin can see exactly what the public page changes
 *  to. Publish button is disabled until the draft actually loads. */
export function PublishDiffModal({
  productId,
  productTitle,
  liveProduct,
  getDraft,
  onClose,
  onPublish,
}: {
  productId: string;
  productTitle: string;
  liveProduct: any;
  getDraft: (args: { data: { product_id: string } }) => Promise<any>;
  onClose: () => void;
  onPublish: () => Promise<void>;
}) {
  const { data: draft, isLoading } = useQuery({
    queryKey: ["product-draft-diff", productId],
    queryFn: () => getDraft({ data: { product_id: productId } }),
  });
  const [publishing, setPublishing] = useState(false);
  const liveFaq: Array<{ q: string; a: string }> = Array.isArray(liveProduct?.faq)
    ? liveProduct.faq
    : [];
  const draftFaq: Array<{ q: string; a: string }> = Array.isArray(draft?.faq) ? draft.faq : [];
  const livePillars: any = liveProduct?.pillars ?? {};
  const draftPillars: any = draft?.pillars ?? {};
  const pillarKeys = ["iman", "leadership", "workrate", "ikhlas", "respect"] as const;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-card p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[95dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-amber-500/40 bg-card p-4 sm:p-6"
      >
        <h3 className="font-display text-lg font-bold text-amber-100">
          Review before publishing — {productTitle}
        </h3>
        <p className="mt-1 text-[11px] text-amber-200/70">
          Confirm the diff below. Publish rewrites the live storefront copy.
        </p>
        {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading draft…</p>}
        {!isLoading && !draft && (
          <p className="mt-4 text-sm text-rose-300">No draft found — close and refresh.</p>
        )}
        {draft && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-3">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                Live (current public page)
              </p>
              <p className="mt-2 text-[11px] font-semibold text-muted-foreground">
                FAQ ({liveFaq.length})
              </p>
              {liveFaq.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">— none —</p>
              ) : (
                <ul className="mt-1 space-y-1.5 text-[11px] text-foreground/80">
                  {liveFaq.map((f, i) => (
                    <li key={i}>
                      <b className="text-muted-foreground">Q:</b> {f.q}
                      <br />
                      <b className="text-muted-foreground">A:</b> {f.a}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] font-semibold text-muted-foreground">Pillars</p>
              {pillarKeys.map((k) => (
                <p key={k} className="mt-1 text-[11px] text-foreground/80">
                  <b className="uppercase text-muted-foreground">{k}:</b>{" "}
                  {(livePillars as any)?.[k] || (
                    <span className="italic text-muted-foreground">— empty —</span>
                  )}
                </p>
              ))}
            </div>
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
              <p className="text-[10px] uppercase tracking-widest text-amber-200/80">
                Draft (will replace live)
              </p>
              <p className="mt-2 text-[11px] font-semibold text-amber-100">
                FAQ ({draftFaq.length})
              </p>
              {draftFaq.length === 0 ? (
                <p className="text-[11px] text-amber-100/40">— none —</p>
              ) : (
                <ul className="mt-1 space-y-1.5 text-[11px] text-amber-100/90">
                  {draftFaq.map((f, i) => {
                    const same = liveFaq[i]?.q === f.q && liveFaq[i]?.a === f.a;
                    return (
                      <li key={i} className={same ? "opacity-60" : ""}>
                        <b>Q:</b> {f.q}
                        <br />
                        <b>A:</b> {f.a}
                        {!same && <span className="ml-1 text-[9px] text-amber-300">● changed</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-[11px] font-semibold text-amber-100">Pillars</p>
              {pillarKeys.map((k) => {
                const same =
                  ((livePillars as any)?.[k] ?? "") === ((draftPillars as any)?.[k] ?? "");
                return (
                  <p
                    key={k}
                    className={`mt-1 text-[11px] ${same ? "text-amber-100/60" : "text-amber-50"}`}
                  >
                    <b className="uppercase">{k}:</b>{" "}
                    {(draftPillars as any)?.[k] || (
                      <span className="italic opacity-50">— empty —</span>
                    )}
                    {!same && <span className="ml-1 text-[9px] text-amber-300">● changed</span>}
                  </p>
                );
              })}
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-full px-4 py-2 text-xs text-muted-foreground">
            Cancel
          </button>
          <button
            disabled={!draft || publishing}
            onClick={async () => {
              setPublishing(true);
              try {
                await onPublish();
              } finally {
                setPublishing(false);
              }
            }}
            className="rounded-full bg-amber-500 px-5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {publishing ? "Publishing…" : "Confirm & publish"}
          </button>
        </div>
      </div>
    </div>
  );
}

