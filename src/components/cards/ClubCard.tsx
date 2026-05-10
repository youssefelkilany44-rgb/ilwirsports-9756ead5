import { Link } from "@tanstack/react-router";

type Club = {
  id: string;
  name: string;
  members: number;
  crest: string;
  banner: string;
  sport: string;
  city: string;
};

export function ClubCard({ c }: { c: Club }) {
  return (
    <Link
      to="/clubs/$clubId"
      params={{ clubId: c.id }}
      className="group relative block min-w-[220px] overflow-hidden rounded-3xl border border-border bg-card shadow-elegant transition hover:border-gold/30"
    >
      <div className="relative h-24 w-full overflow-hidden">
        <img src={c.banner} alt="" className="h-full w-full object-cover opacity-60 transition group-hover:opacity-80" loading="lazy" />
        <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
      </div>
      <div className="-mt-8 flex items-center gap-3 p-4">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-border bg-graphite shadow-elegant">
          <img src={c.crest} alt="" className="h-full w-full object-cover" loading="lazy" />
        </div>
        <div className="min-w-0 flex-1 pt-3">
          <p className="truncate font-display text-sm font-bold text-pearl">{c.name}</p>
          <p className="text-[11px] text-mist">{c.sport} · {c.city}</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-emerald-glow">{c.members} members</p>
        </div>
      </div>
    </Link>
  );
}
