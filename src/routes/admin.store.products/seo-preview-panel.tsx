import React from "react";

/** Renders the meta tags + JSON-LD (Product + FAQPage) exactly as the public
 *  product route will output them, so admins can validate SEO before saving. */
export function SeoPreviewPanel({ v, hasImage }: { v: any; hasImage: boolean }) {
  const url = `https://ilwirsports.app/product/${v.slug || "your-slug"}`;
  const metaTitle = (v.seo_title && v.seo_title.trim()) || `${v.title || "Untitled"} — ILWIR Store`;
  const metaDesc =
    (v.seo_description && v.seo_description.trim()) ||
    (v.description ?? "").trim().slice(0, 158) ||
    "Shop premium ILWIR sports gear — curated by players, hosts, and clubs.";
  const price = ((Number(v.price_cents) || 0) / 100).toFixed(2);
  const keywords = v.seo_keywords_text
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean);
  const cleanFaq = (v.faq ?? []).filter((r: any) => r.q?.trim() && r.a?.trim());
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${url}#product`,
        name: v.title || "Untitled",
        url,
        description: v.description || undefined,
        sku: v.slug,
        brand: { "@type": "Brand", name: "ILWIR" },
        offers: {
          "@type": "Offer",
          url,
          priceCurrency: v.currency || "MYR",
          price,
          availability: "https://schema.org/InStock",
        },
      },
      cleanFaq.length > 0 && {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: cleanFaq.map((f: any) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ].filter(Boolean),
  };
  const titleLen = metaTitle.length;
  const descLen = metaDesc.length;
  return (
    <div className="mt-4 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-3 sm:col-span-2">
      <div className="mb-2 text-[11px] uppercase tracking-widest text-foreground/80">
        SEO preview — exactly what search engines & social share cards will see
      </div>
      {!hasImage && (
        <div className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-100">
          ⚠ No product image — social previews will fall back to the ILWIR site logo. Add a hero
          image below.
        </div>
      )}
      <div className="rounded-lg bg-card p-3">
        <p className="text-[11px] text-muted-foreground">Google result</p>
        <p className="mt-1 truncate text-sm text-sky-300">
          {metaTitle}
          <span
            className={`ml-2 text-[10px] ${titleLen > 60 ? "text-rose-300" : "text-emerald-300/60"}`}
          >
            {titleLen}/60
          </span>
        </p>
        <p className="text-[11px] text-muted-foreground">{url}</p>
        <p className="mt-1 text-xs text-foreground/80">
          {metaDesc}
          <span
            className={`ml-2 text-[10px] ${descLen > 160 ? "text-rose-300" : "text-emerald-300/60"}`}
          >
            {descLen}/160
          </span>
        </p>
        {keywords.length > 0 && (
          <p className="mt-1 text-[10px] text-muted-foreground">keywords: {keywords.join(", ")}</p>
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-foreground/80 hover:text-sky-100">
          View JSON-LD (Product{cleanFaq.length > 0 ? " + FAQPage" : ""})
        </summary>
        <pre className="mt-1 max-h-56 overflow-auto rounded-lg bg-card p-2 text-[10px] text-foreground/70">
          {JSON.stringify(graph, null, 2)}
        </pre>
      </details>
    </div>
  );
}

