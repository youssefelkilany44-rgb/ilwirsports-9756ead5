import { Link } from "@tanstack/react-router";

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
        <img src={p.image} alt="" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" />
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
