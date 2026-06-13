import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductDetail } from "@/components/store/ProductDetail";

const FAQS = [
  {
    q: "How does the ILWIR kit fit?",
    a: "Cut for athletes — true to size with a tailored athletic fit. Size up if you prefer a relaxed drape.",
  },
  {
    q: "What's the fabric made of?",
    a: "Performance polyester engineered for moisture-wicking, four-way stretch, and rapid dry-down between sets.",
  },
  {
    q: "Care instructions?",
    a: "Cold machine wash inside-out, low tumble dry. Skip fabric softener to preserve the technical finish.",
  },
];

export const Route = createFileRoute("/_tabs/product/$slug")({
  head: ({ params }) => {
    const url = `https://ilwirsports.app/product/${params.slug}`;
    const title = `${params.slug} — ILWIR Store`;
    const description =
      "Shop premium ILWIR sports gear — curated by players, hosts, and clubs.";
    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Product",
          "@id": `${url}#product`,
          name: params.slug,
          url,
          brand: { "@type": "Brand", name: "ILWIR" },
          offers: {
            "@type": "Offer",
            url,
            priceCurrency: "MYR",
            availability: "https://schema.org/InStock",
          },
        },
        {
          "@type": "BreadcrumbList",
          "@id": `${url}#crumbs`,
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: "https://ilwirsports.app/" },
            { "@type": "ListItem", position: 2, name: "Store", item: "https://ilwirsports.app/store" },
            { "@type": "ListItem", position: 3, name: params.slug, item: url },
          ],
        },
        {
          "@type": "FAQPage",
          "@id": `${url}#faq`,
          mainEntity: FAQS.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        },
      ],
    };
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "product" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(graph) }],
    };
  },
  component: ProductRoute,
});

function ProductRoute() {
  const { slug } = Route.useParams();
  return (
    <FeatureGate feature="store">
      <ProductDetail slug={slug} source="live" mode="real" />
    </FeatureGate>
  );
}
