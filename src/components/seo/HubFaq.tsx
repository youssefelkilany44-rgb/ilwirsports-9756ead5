/**
 * Spec 016 FR-016-31 — visible FAQ at the foot of a public hub. It renders the
 * same Q&A that the hub's FAQPage JSON-LD carries, in plain SSR HTML, so
 * crawlers and AI answer engines that don't run JS still read it.
 * Copy is English for now (matches the JSON-LD); see Spec 016 OI for i18n.
 */
import type { FaqItem } from "@/lib/seo-jsonld";

export function HubFaq({ items, heading = "Questions" }: { items: FaqItem[]; heading?: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="hub-faq-heading" className="mx-auto mt-10 max-w-screen-md px-5 pb-28">
      <h2 id="hub-faq-heading" className="font-display text-base font-bold text-pearl">
        {heading}
      </h2>
      <dl className="mt-3 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
        {items.map((f) => (
          <div key={f.question} className="p-4">
            <dt className="text-sm font-semibold text-pearl">{f.question}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-mist">{f.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
