import { createFileRoute, Link } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductCard } from "@/components/cards/ProductCard";
import { products } from "@/lib/mock";
import { Search, ShoppingBag, Heart } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { SponsorDock } from "@/components/sponsors/SponsorDock";

export const Route = createFileRoute("/_tabs/store")({
  head: () => ({ meta: [{ title: "Store — ILWIR" }] }),
  component: () => (<FeatureGate feature="store"><StorePage /></FeatureGate>),
});

function StorePage() {
  return (
    <div className="pb-24">
      <section className="px-5 pt-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold text-pearl">Store</h1>
            <p className="mt-1 text-sm text-mist">Wear the code. Carry the crest.</p>
          </div>
          <div className="flex gap-2">
            <button className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
              <Heart className="h-4 w-4" />
            </button>
            <Link to="/cart" className="relative grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
              <ShoppingBag className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <PersonalMotivation surface="store" className="mt-4" />

        <div className="mt-3 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
          <Search className="h-4 w-4 text-mist" />
          <input placeholder="Search jerseys, hoodies, accessories" className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none" />
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {["All", "Jerseys", "Hoodies", "Shorts", "Socks", "Accessories"].map((t, i) => (
            <button
              key={t}
              className={
                i === 0
                  ? "shrink-0 rounded-full bg-pearl px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx"
                  : "shrink-0 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist"
              }
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* Hero drop */}
      <section className="mx-5 mt-5 overflow-hidden rounded-3xl border border-gold/30 bg-card shadow-gold-soft">
        <div className="relative h-56 w-full">
          <SmartImage
            src={products[0].image}
            alt={products[0].name}
            width={720}
            sizes="(max-width: 640px) 100vw, 720px"
            loading="eager"
            fetchPriority="high"
            surface="store-hero"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
          <span className="absolute left-4 top-4 rounded-full bg-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-onyx">
            Drop · Limited
          </span>
        </div>
        <div className="flex items-center gap-3 p-5">
          <div className="flex-1">
            <p className="font-display text-lg font-bold text-pearl">{products[0].name}</p>
            <p className="text-[11px] text-mist">Front · Back · Detail views · Sizes XS–XXL</p>
          </div>
          <button className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft">
            ${products[0].price}
          </button>
        </div>
      </section>

      <h2 className="mt-6 px-5 font-display text-lg font-bold text-pearl">Trending</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 px-5">
        {products.map((p) => <ProductCard key={p.id} p={p} />)}
      </div>

      <SponsorDock />
    </div>
  );
}
