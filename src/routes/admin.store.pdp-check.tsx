/**
 * Admin — Mobile PDP layout checklist.
 *
 * Renders the live public product page inside iframes at four common phone
 * widths (320 / 360 / 375 / 390 px) so an admin can visually confirm that
 * reviews, FAQ, and trust badges don't clip or overlap before publishing.
 *
 * Read-only. No checkout / publishing side effects.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/admin/store/pdp-check")({
  validateSearch: (s: Record<string, unknown>) => ({
    slug: typeof s.slug === "string" ? s.slug : "",
  }),
  component: PdpCheckPage,
});

const WIDTHS = [320, 360, 375, 390] as const;

function PdpCheckPage() {
  const { slug: initial } = Route.useSearch();
  const [slug, setSlug] = useState(initial);
  const [pending, setPending] = useState(initial);

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">
      <header className="mb-4">
        <h1 className="font-display text-2xl text-pearl">
          Mobile PDP layout checklist
        </h1>
        <p className="mt-1 text-sm text-emerald-200/70">
          Preview the live public product page at the four most common phone
          widths. Scroll each frame end-to-end and verify reviews, FAQ, and
          trust badges never clip, overlap, or cause horizontal scroll.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSlug(pending.trim());
        }}
        className="mb-4 flex flex-wrap items-center gap-2"
      >
        <label className="text-xs uppercase tracking-widest text-emerald-300/70">
          Product slug
        </label>
        <input
          value={pending}
          onChange={(e) => setPending(e.target.value)}
          placeholder="e.g. ilwir-training-tee"
          className="min-w-[220px] flex-1 rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50"
        />
        <button
          type="submit"
          className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400"
        >
          Preview
        </button>
      </form>

      <ul className="mb-4 rounded-2xl border border-emerald-900/40 bg-black/30 p-3 text-xs text-emerald-100">
        <li>• Reviews avatar + verified badge fits on one row without truncating oddly.</li>
        <li>• FAQ question wraps to two lines instead of clipping the chevron.</li>
        <li>• Trust badges stack cleanly — no icon overlap.</li>
        <li>• No horizontal scroll anywhere in the page.</li>
        <li>• Sticky CTA never covers the price row.</li>
      </ul>

      {!slug ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          Enter a product slug above to load the four phone previews.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WIDTHS.map((w) => (
            <div
              key={w}
              className="rounded-2xl border border-emerald-900/40 bg-black/30 p-2"
            >
              <div className="mb-2 flex items-center justify-between text-xs text-emerald-200/80">
                <span>{w}px</span>
                <a
                  href={`/product/${slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-300 hover:underline"
                >
                  Open ↗
                </a>
              </div>
              <div className="overflow-hidden rounded-xl bg-black">
                <iframe
                  title={`PDP ${w}px`}
                  src={`/product/${slug}`}
                  style={{
                    width: `${w}px`,
                    height: "780px",
                    border: "0",
                    display: "block",
                    margin: "0 auto",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
