import { Link } from "@tanstack/react-router";
import { SmartImage } from "@/components/SmartImage";

type Product = {
  id: string;
  name: string;
  price: number;
  tag: string | null;
  image: string;
};

export function ProductCard({ p }: { p: Product }) {
  return (
    <Link to="/store" className="group relative block overflow-hidden rounded-3xl border border-border bg-card shadow-elegant transition hover:border-gold/30">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
        <SmartImage
          src={p.image}
          alt={p.name}
          width={320}
          sizes="(max-width: 640px) 50vw, 320px"
          surface="store-grid"
          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
        />
        {p.tag && (
          <span className="absolute left-3 top-3 rounded-full bg-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-onyx">
            {p.tag}
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-2 p-3">
        <div className="min-w-0">
          <p className="truncate font-display text-[13px] font-semibold text-pearl">{p.name}</p>
          <p className="text-[11px] text-mist">USD {p.price}</p>
        </div>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft">+</span>
      </div>
    </Link>
  );
}
