import { createFileRoute, Link } from "@tanstack/react-router";
import { LiveNearYou } from "@/components/LiveNearYou";
import { SectionHeader } from "@/components/SectionHeader";
import { SessionCard } from "@/components/cards/SessionCard";
import { ClubCard } from "@/components/cards/ClubCard";
import { ProductCard } from "@/components/cards/ProductCard";
import { sessions, clubs, products, sponsors, whatsappCommunities } from "@/lib/mock";
import { CheckCircle2, Trophy, MessagesSquare } from "lucide-react";

export const Route = createFileRoute("/_tabs/")({
  head: () => ({
    meta: [
      { title: "ILWIR Sports — No Ego. Just ILWIR." },
      { name: "description", content: "Premium Islamic sports super-app: sessions, clubs, tournaments, deen, brotherhood, commerce." },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  return (
    <div>
      {/* Hero greeting */}
      <section className="px-5 pt-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          As-salāmu ʿalaykum, Adam
        </p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-[1.05] text-pearl">
          Lead with <span className="text-gradient-emerald">workrate</span>.
          <br />
          Play with <span className="text-gradient-gold">ikhlas</span>.
        </h1>
      </section>

      <LiveNearYou
        count={sessions.filter((s) => s.live).length}
        liveSessionId={sessions.find((s) => s.live)?.id}
      />

      {/* Quick stats */}
      <section className="mx-5 mt-5 grid grid-cols-3 gap-2.5">
        {[
          { label: "Sessions", value: "12" },
          { label: "Streak", value: "7d" },
          { label: "MVPs", value: "3" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-card p-3 text-center shadow-elegant">
            <p className="font-display text-xl font-bold text-pearl">{s.value}</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{s.label}</p>
          </div>
        ))}
      </section>

      {/* Nearby sessions */}
      <SectionHeader eyebrow="Nearby" title="Sessions tonight" />
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
        {sessions.map((s) => (
          <div key={s.id} className="snap-start">
            <SessionCard s={s} compact />
          </div>
        ))}
      </div>

      {/* Tournament highlight */}
      <Link to="/tournaments" className="mx-5 mt-6 block overflow-hidden rounded-3xl border border-gold/30 bg-card shadow-gold-soft">
        <div className="flex items-center gap-3 p-5">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
            <Trophy className="h-6 w-6 text-onyx" />
          </div>
          <div className="flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
              Tournaments
            </p>
            <p className="font-display text-base font-bold text-pearl">
              Brackets · Live scoring · MVP voting
            </p>
            <p className="text-[11px] text-mist">Host or join a tournament</p>
          </div>
          <span className="rounded-full bg-gold px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
            Enter
          </span>
        </div>
      </Link>

      {/* Recommended clubs */}
      <SectionHeader eyebrow="Brotherhood" title="Recommended clubs" />
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
        {clubs.map((c) => (
          <div key={c.id} className="snap-start">
            <ClubCard c={c} />
          </div>
        ))}
      </div>

      {/* WhatsApp Communities */}
      <SectionHeader eyebrow="Verified" title="WhatsApp communities" />
      <div className="space-y-2 px-5">
        {whatsappCommunities.map((w) => (
          <div key={w.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-core/15">
              <MessagesSquare className="h-5 w-5 text-emerald-glow" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate font-display text-sm font-semibold text-pearl">
                {w.name}
                {w.verified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" />}
              </p>
              <p className="text-[11px] text-mist">{w.region} · {w.members} members</p>
            </div>
            <button className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
              Join
            </button>
          </div>
        ))}
      </div>

      {/* Jersey drops */}
      <SectionHeader eyebrow="Drops" title="Jersey drops" />
      <div className="grid grid-cols-2 gap-3 px-5">
        {products.slice(0, 2).map((p) => <ProductCard key={p.id} p={p} />)}
      </div>

      {/* Sponsors strip */}
      <section className="mx-5 mt-8 mb-2 rounded-2xl border border-border bg-card/60 p-4">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          Powered by
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {sponsors.map((s) => (
            <span key={s.id} className="font-display text-[11px] font-bold uppercase tracking-[0.25em] text-pearl/70">
              {s.name}
            </span>
          ))}
        </div>
      </section>

      <p className="mt-6 px-5 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
        Iman · Leadership · Workrate · Ikhlas · Respect
      </p>
    </div>
  );
}
