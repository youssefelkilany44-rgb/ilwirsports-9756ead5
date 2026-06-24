import * as React from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { SmartImage } from "@/components/SmartImage";
import { tap, transitions } from "@/lib/motion";

type Product = {
  id: string;
  name: string;
  price: number;
  tag: string | null;
  image: string;
};

function ProductCardImpl({ p }: { p: Product }) {
  return (
    <motion.div whileTap={tap} transition={transitions.spring}>
      <Link
        to="/store"
        className="group relative block overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-depth-1 transition-[border-color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm"
      >
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
          <SmartImage
            src={p.image}
            alt={p.name}
            width={320}
            sizes="(max-width: 640px) 50vw, 320px"
            surface="store-grid"
            className="h-full w-full object-cover transition duration-700 ease-[var(--ease-out-quart)] group-hover:scale-[1.06]"
          />
          {/* Fabric shimmer sweep on hover */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(115deg,transparent_38%,oklch(1_0_0/0.18)_50%,transparent_62%)] transition-transform duration-700 ease-[var(--ease-out-quart)] group-hover:translate-x-full"
          />
          {p.tag && (
            <span className="absolute left-3 top-3 rounded-full bg-gradient-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-onyx glow-gold-sm">
              {p.tag}
            </span>
          )}
        </div>
        <div className="flex items-end justify-between gap-2 p-3">
          <div className="min-w-0">
            <p className="truncate font-display text-[13px] font-semibold text-pearl">{p.name}</p>
            <p className="text-[11px] text-mist">MYR {p.price}</p>
          </div>
          <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-emerald text-primary-foreground glow-emerald-sm transition-transform duration-[var(--dur-base)] group-hover:scale-110">
            +
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

export const ProductCard = React.memo(ProductCardImpl);
