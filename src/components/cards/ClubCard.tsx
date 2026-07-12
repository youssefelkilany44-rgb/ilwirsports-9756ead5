import * as React from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { tap, transitions } from "@/lib/motion";

type Club = {
  id: string;
  name: string;
  members: number;
  crest: string;
  banner: string;
  sport: string;
  city: string;
};

function ClubCardImpl({ c }: { c: Club }) {
  return (
    <motion.div whileTap={tap} transition={transitions.spring} className="min-w-[220px]">
      <Link
        to="/clubs/$clubId"
        params={{ clubId: c.id }}
        className="group relative block overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-depth-1 transition-[border-color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-spring)] hover:border-[var(--border-active-gold)] hover:glow-gold-sm"
      >
        <div className="relative h-24 w-full overflow-hidden">
          <img
            src={c.banner}
            alt=""
            className="h-full w-full object-cover opacity-60 transition duration-700 ease-[var(--ease-out-quart)] group-hover:scale-[1.05] group-hover:opacity-90"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
        </div>
        <div className="-mt-8 flex items-center gap-3 p-4">
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-border bg-graphite shadow-depth-2">
            <img src={c.crest} alt="" className="h-full w-full object-cover" loading="lazy" />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-2xl ring-0 transition-all duration-[var(--dur-slow)] ease-[var(--ease-spring)] group-hover:ring-2 group-hover:ring-gold/55"
            />
          </div>
          <div className="min-w-0 flex-1 pt-3">
            <p className="truncate font-display text-sm font-bold text-pearl">{c.name}</p>
            <p className="text-[11px] text-mist">
              {c.sport} · {c.city}
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-gold">
              {c.members} members
            </p>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export const ClubCard = React.memo(ClubCardImpl);
