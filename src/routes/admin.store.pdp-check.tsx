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
        <h1 className="font-display text-2xl text-pearl">Mobile PDP layout checklist</h1>
        <p className="mt-1 text-sm text-emerald-200/70">
          Preview the live public product page at the four most common phone widths. Scroll each
          frame end-to-end and verify reviews, FAQ, and trust badges never clip, overlap, or cause
          horizontal scroll.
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
            <PdpFrame key={w} width={w} slug={slug} />
          ))}
        </div>
      )}
    </div>
  );
}

type FrameStatus = "loading" | "pass" | "fail";

function PdpFrame({ width, slug }: { width: number; slug: string }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [status, setStatus] = useState<FrameStatus>("loading");
  const [issues, setIssues] = useState<string[]>([]);

  const inspect = () => {
    try {
      const doc = ref.current?.contentDocument;
      if (!doc) {
        setStatus("fail");
        setIssues(["Preview blocked — open in a new tab"]);
        return;
      }
      const problems: string[] = [];
      const scrollW = doc.documentElement.scrollWidth;
      if (scrollW > width + 1) problems.push(`Horizontal scroll: ${scrollW}px > ${width}px`);
      const zones = [
        { sel: "[data-pdp='reviews'], [data-testid='reviews']", label: "Reviews" },
        { sel: "[data-pdp='faq'], [data-testid='faq']", label: "FAQ" },
        { sel: "[data-pdp='trust'], [data-testid='trust-badges']", label: "Trust badges" },
      ];
      for (const z of zones) {
        const el = doc.querySelector(z.sel) as HTMLElement | null;
        if (!el) continue;
        if (el.scrollWidth > el.clientWidth + 1) problems.push(`${z.label} clips horizontally`);
      }
      setIssues(problems);
      setStatus(problems.length ? "fail" : "pass");
    } catch {
      setStatus("fail");
      setIssues(["Cross-origin frame — can't auto-check; verify visually"]);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-900/40 bg-black/30 p-2">
      <div className="mb-2 flex items-center justify-between text-xs text-emerald-200/80">
        <span>{width}px</span>
        <div className="flex items-center gap-2">
          {status === "pass" && (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> Pass
            </span>
          )}
          {status === "fail" && (
            <span className="inline-flex items-center gap-1 text-amber-200">
              <AlertTriangle className="h-3 w-3" /> Fail
            </span>
          )}
          <a
            href={`/product/${slug}`}
            target="_blank"
            rel="noreferrer"
            className="text-emerald-300 hover:underline"
          >
            Open ↗
          </a>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl bg-black">
        <iframe
          ref={ref}
          title={`PDP ${width}px`}
          src={`/product/${slug}`}
          onLoad={inspect}
          style={{
            width: `${width}px`,
            height: "780px",
            border: "0",
            display: "block",
            margin: "0 auto",
          }}
        />
      </div>
      {issues.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-amber-100">
          {issues.map((i, k) => (
            <li key={k}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
