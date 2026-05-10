import { createFileRoute } from "@tanstack/react-router";
import { ClubCard } from "@/components/cards/ClubCard";
import { clubs } from "@/lib/mock";
import { Trophy, Plus, Crown } from "lucide-react";

export const Route = createFileRoute("/_tabs/clubs")({
  head: () => ({ meta: [{ title: "Clubs — ILWIR" }] }),
  component: ClubsPage,
});

function ClubsPage() {
  return (
    <div className="pb-24">
      <section className="px-5 pt-5">
        <h1 className="font-display text-3xl font-bold text-pearl">Clubs</h1>
        <p className="mt-1 text-sm text-mist">Build your brotherhood. Lead from the front.</p>
      </section>

      {/* My club hero */}
      <section className="mx-5 mt-5 overflow-hidden rounded-3xl border border-gold/25 bg-card shadow-gold-soft">
        <div
          className="h-28 w-full bg-cover bg-center"
          style={{ backgroundImage: `url(${clubs[0].banner})` }}
        />
        <div className="-mt-10 flex items-end gap-3 p-5">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-onyx bg-graphite shadow-elegant">
            <img src={clubs[0].crest} alt="" className="h-full w-full object-cover" />
          </div>
          <div className="flex-1 pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">My club · Captain</p>
            <p className="font-display text-lg font-bold text-pearl">{clubs[0].name}</p>
            <p className="text-[11px] text-mist">{clubs[0].members} members · {clubs[0].city}</p>
          </div>
          <Crown className="h-5 w-5 text-gold" />
        </div>

        <div className="grid grid-cols-4 gap-1 border-t border-border px-2 py-2 text-center text-[10px] uppercase tracking-[0.18em]">
          {[
            { l: "Sessions", v: "8" },
            { l: "Wins", v: "12" },
            { l: "Trophies", v: "3" },
            { l: "Rank", v: "#2" },
          ].map((m) => (
            <div key={m.l} className="rounded-xl py-2">
              <p className="font-display text-base font-bold text-pearl">{m.v}</p>
              <p className="text-mist">{m.l}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Club tabs preview */}
      <div className="mx-5 mt-4 flex gap-2 overflow-x-auto">
        {["Overview", "Sessions", "Tournaments", "Crew", "Gallery", "Store", "Sponsors"].map((t, i) => (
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

      {/* Tournament card inside club */}
      <section className="mx-5 mt-4 rounded-3xl border border-border bg-card p-5 shadow-elegant">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-gold">
            <Trophy className="h-5 w-5 text-onyx" />
          </div>
          <div className="flex-1">
            <p className="font-display text-sm font-bold text-pearl">ILWIR Cup '26</p>
            <p className="text-[11px] text-mist">Quarter-final · vs Crescent United</p>
          </div>
          <span className="rounded-full bg-emerald-core/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-glow">
            Sat 8PM
          </span>
        </div>

        {/* Mini bracket */}
        <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] text-mist">
          {["Group A", "Quarters", "Semis"].map((round) => (
            <div key={round} className="rounded-xl border border-border bg-graphite p-2">
              <p className="text-[9px] uppercase tracking-[0.2em] text-mist">{round}</p>
              <p className="mt-1 font-semibold text-pearl">Al-Madinah</p>
              <p className="text-pearl/70">3 — 1</p>
              <p className="text-mist">Crescent</p>
            </div>
          ))}
        </div>
      </section>

      <h2 className="mt-8 px-5 font-display text-lg font-bold text-pearl">Explore clubs</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 px-5">
        {clubs.map((c) => (
          <ClubCard key={c.id} c={c} />
        ))}
      </div>

      <button className="fixed bottom-24 right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft">
        <Plus className="h-6 w-6" />
      </button>
    </div>
  );
}
