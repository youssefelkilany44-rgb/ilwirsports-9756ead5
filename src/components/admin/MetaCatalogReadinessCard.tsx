/**
 * Spec 026 T081 — Meta catalog + Reels readiness, for staff.
 *
 * Deliberately narrow about what it claims. Two facts are cited from Meta's own
 * pages; everything else is either computed from our code or labelled as an
 * owner step. In particular we do NOT state whether Malaysia is eligible for
 * Meta Shops: the country list could not be read by an agent, and a guess here
 * would send the owner into a setup flow that may not exist for this market.
 */
import { CheckCircle2, CircleDashed, ExternalLink, Info } from "lucide-react";

const PIXEL_REFERENCE = "https://developers.facebook.com/docs/meta-pixel/reference";
const DOMAIN_VERIFICATION = "https://www.facebook.com/business/help/286768115176155";
const FEED_PATH = "/api/public/store-feed/meta.csv";

export function MetaCatalogReadinessCard({ pixelConfigured }: { pixelConfigured: boolean }) {
  return (
    <section
      aria-labelledby="meta-readiness-title"
      className="rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <h2 id="meta-readiness-title" className="font-semibold text-foreground">
        Meta catalog &amp; Reels readiness
      </h2>
      <p className="mt-1 text-sm text-mist">
        Product tags in a post or Reel need a Meta Shop. Where a Shop is not available, the same
        products can still be advertised from a catalog with Advantage+ catalog ads.
      </p>

      <ul className="mt-4 space-y-3 text-sm">
        <li className="flex gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
          <span className="text-mist">
            <span className="text-foreground">Catalog feed:</span>{" "}
            <code className="break-all font-mono text-xs">{FEED_PATH}</code> — public, read-only, with
            an ETag so Meta&apos;s daily fetch is cheap when nothing changed.
          </span>
        </li>
        <li className="flex gap-2">
          {pixelConfigured ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
          ) : (
            <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
          )}
          <span className="text-mist">
            <span className="text-foreground">Pixel:</span>{" "}
            {pixelConfigured
              ? "VITE_META_PIXEL_ID is set for this build."
              : "VITE_META_PIXEL_ID is not set for this build, so no pixel event is sent."}
          </span>
        </li>
        <li className="flex gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
          <span className="text-mist">
            <span className="text-foreground">Ids match:</span> every pixel event carries{" "}
            <code className="font-mono text-xs">content_ids</code> equal to the feed&apos;s{" "}
            <code className="font-mono text-xs">id</code> column, which is what Meta needs to match
            an event to a catalog product.
          </span>
        </li>
        <li className="flex gap-2">
          <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
          <span className="text-mist">
            <span className="text-foreground">Owner steps:</span> add the feed URL in Commerce
            Manager, verify the domain, then confirm the catalog fetched today.
          </span>
        </li>
      </ul>

      <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-950/20 p-3 text-xs text-amber-100/90">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">Not claimed:</span> whether Meta Shops (and therefore
            in-post product tags) are available for a Malaysian seller. The country list could not be
            read from here, so check it in Commerce Manager before planning around it.
          </span>
        </p>
      </div>

      <p className="mt-3 text-xs text-mist">
        Sources:{" "}
        <a
          href={PIXEL_REFERENCE}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-emerald-300 underline"
        >
          Meta Pixel reference — content_ids/contents are required for Advantage+ catalog ads
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>{" "}
        ·{" "}
        <a
          href={DOMAIN_VERIFICATION}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-emerald-300 underline"
        >
          Domain verification in Meta Business Suite
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
        .
      </p>
    </section>
  );
}
