/**
 * Product editor's optional, explicitly published section layout.
 * This is additive: core buying, price, stock, reviews, canonical ILWIR
 * pillars and FAQ remain in their proven order and are never displaced.
 * Text is React-escaped; media resolves exclusively from existing PDP assets.
 */
import type { PdpSection } from "@/lib/store/pdp-sections";

type Image = { id?: string; url: string; alt?: string | null };

export function PdpCustomSections({
  sections, images, videoUrl,
}: {
  sections: readonly PdpSection[];
  images: readonly Image[];
  videoUrl: string | null;
}) {
  const byId = new Map(images.filter((i) => !!i.id).map((i) => [i.id!, i]));
  return (
    <div data-testid="pdp-custom-sections" className="mx-4 mt-8 space-y-5 md:mx-10">
      {sections.filter((s) => !s.hidden).map((section) => {
        const image = section.image_id ? byId.get(section.image_id) : null;
        if (section.kind === "image" && !image) return null;
        if (section.kind === "video" && !videoUrl) return null;
        return (
          <section
            key={section.id}
            data-pdp-section-id={section.id}
            data-pdp-section-kind={section.kind}
            aria-label={section.title}
            className="rounded-3xl border border-border bg-card/60 p-5 md:p-8"
          >
            <h2 className="font-display text-xl font-bold text-pearl md:text-2xl">
              {section.title}
            </h2>
            {section.body && (
              <p className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-pearl/80">
                {section.body}
              </p>
            )}
            {section.kind === "highlights" && (
              <ul className="mt-4 list-inside list-disc space-y-2 text-pearl/80">
                {(section.items ?? []).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            )}
            {section.kind === "image" && image && (
              <img
                src={image.url}
                alt={image.alt || section.title}
                loading="lazy"
                decoding="async"
                className="mt-4 max-h-[560px] w-full rounded-2xl object-contain"
              />
            )}
            {section.kind === "video" && videoUrl && (
              <video
                src={videoUrl}
                controls
                playsInline
                preload="none"
                aria-label={section.title}
                className="mt-4 aspect-video w-full rounded-2xl bg-black"
              />
            )}
            {section.kind === "faq" && (
              <div className="mt-4 space-y-2">
                {(section.faqs ?? []).map((faq, i) => (
                  <details key={i} className="rounded-xl border border-border px-4 py-3">
                    <summary className="cursor-pointer font-semibold text-pearl">
                      {faq.question}
                    </summary>
                    <p className="mt-2 whitespace-pre-line text-sm text-pearl/80">
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
