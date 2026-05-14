import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPreviewStorefront } from "@/lib/store-preview.functions";
import { Sparkles, Package } from "lucide-react";

export const Route = createFileRoute("/admin/store/preview/")({ component: PreviewIndex });

const STATUS_CHIP: Record<string, string> = {
  draft: "bg-amber-500/20 text-amber-100 ring-amber-400/30",
  scheduled: "bg-sky-500/20 text-sky-100 ring-sky-400/30",
  published: "bg-emerald-500/20 text-emerald-100 ring-emerald-400/30",
};

function PreviewIndex() {
  const fetch = useServerFn(getPreviewStorefront);
  const { data, isLoading } = useQuery({ queryKey: ["preview-storefront"], queryFn: () => fetch() });

  const sections = data?.sections ?? [];
  const products = data?.products ?? [];
  const collections = data?.collections ?? [];

  return (
    <div className="px-4 pb-16 pt-6 md:px-10">
      {/* Cinematic faux hero pulled from first hero_banner section if present */}
      {sections.find((s: any) => s.kind === "hero_banner") ? (
        <PreviewHero section={sections.find((s: any) => s.kind === "hero_banner")} />
      ) : (
        <DefaultHero />
      )}

      {collections.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-bold text-emerald-50">Collections</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            {collections.map((c: any) => (
              <div
                key={c.id}
                className="group relative overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/40"
              >
                {c.hero_url ? (
                  <div
                    className="h-32 w-full bg-cover bg-center"
                    style={{ backgroundImage: `url(${c.hero_url})` }}
                  />
                ) : (
                  <div className="grid h-32 place-items-center bg-gradient-to-br from-emerald-900/40 to-black/40">
                    <Sparkles className="h-7 w-7 text-emerald-300/60" />
                  </div>
                )}
                <div className="p-3">
                  <p className="font-display text-sm text-emerald-50">{c.title}</p>
                  <p className="text-[11px] text-emerald-200/50">{c.subtitle}</p>
                </div>
                <span
                  className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ring-1 ${
                    STATUS_CHIP[c.status] ?? STATUS_CHIP.draft
                  }`}
                >
                  {c.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12">
        <div className="flex items-end justify-between">
          <h2 className="font-display text-xl font-bold text-emerald-50">All products</h2>
          <span className="text-xs text-emerald-200/50">{products.length} items</span>
        </div>

        {isLoading && <p className="mt-6 text-emerald-200/50">Loading…</p>}
        {!isLoading && products.length === 0 && (
          <div className="mt-6 rounded-3xl border border-dashed border-emerald-900/40 p-10 text-center">
            <Package className="mx-auto h-8 w-8 text-emerald-300/50" />
            <p className="mt-3 text-sm text-emerald-200/60">No products yet — create one to preview.</p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p: any) => {
            const img =
              (p.product_images ?? []).sort((a: any, b: any) => a.position - b.position)[0]?.url;
            return (
              <Link
                key={p.id}
                to={"/admin/store/preview/product/$slug" as any}
                params={{ slug: p.slug } as any}
                className="group relative overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/40 transition hover:border-emerald-400/40 hover:shadow-[0_0_30px_rgba(52,211,153,0.15)]"
              >
                {img ? (
                  <div
                    className="aspect-square w-full bg-cover bg-center transition duration-500 group-hover:scale-105"
                    style={{ backgroundImage: `url(${img})` }}
                  />
                ) : (
                  <div className="aspect-square w-full bg-gradient-to-br from-emerald-900/30 to-black/40" />
                )}
                <div className="p-3">
                  <p className="line-clamp-1 font-display text-sm text-emerald-50">{p.title}</p>
                  <p className="text-[11px] text-emerald-200/60">
                    {p.currency} {(p.price_cents / 100).toFixed(2)}
                  </p>
                </div>
                <span
                  className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ring-1 ${
                    STATUS_CHIP[p.status] ?? STATUS_CHIP.draft
                  }`}
                >
                  {p.status ?? "draft"}
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function PreviewHero({ section }: { section: any }) {
  const headline = section.payload?.headline || section.title || "Drop loading…";
  const subhead = section.payload?.subhead || section.payload?.subtitle;
  const image = section.payload?.image_url;
  return (
    <div className="relative overflow-hidden rounded-3xl border border-emerald-900/40 bg-gradient-to-br from-emerald-950/60 via-black to-black">
      {image && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-50"
          style={{ backgroundImage: `url(${image})` }}
        />
      )}
      <div className="relative px-6 py-12 md:px-10 md:py-20">
        <span className="inline-block rounded-full bg-emerald-500/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-100 ring-1 ring-emerald-400/30">
          Featured
        </span>
        <h1 className="mt-4 max-w-2xl font-display text-4xl font-black text-emerald-50 md:text-6xl">
          {headline}
        </h1>
        {subhead && <p className="mt-3 max-w-xl text-sm text-emerald-100/70">{subhead}</p>}
      </div>
    </div>
  );
}

function DefaultHero() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-emerald-900/40 bg-gradient-to-br from-emerald-950/60 via-black to-emerald-950/40 px-6 py-12 md:px-10 md:py-16">
      <span className="inline-block rounded-full bg-emerald-500/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-100 ring-1 ring-emerald-400/30">
        Sandbox storefront
      </span>
      <h1 className="mt-4 font-display text-3xl font-black text-emerald-50 md:text-5xl">
        Walk the full ILWIR Store before launch.
      </h1>
      <p className="mt-3 max-w-xl text-sm text-emerald-100/60">
        Add a hero_banner section in the Homepage builder to replace this with your live drop reveal.
      </p>
    </div>
  );
}
