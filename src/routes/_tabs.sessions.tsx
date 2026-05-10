import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SessionCard } from "@/components/cards/SessionCard";
import { sessions } from "@/lib/mock";
import { Search, SlidersHorizontal, Plus, MapPinned } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_tabs/sessions")({
  head: () => ({ meta: [{ title: "Sessions — ILWIR" }] }),
  component: SessionsPage,
});

const sports = ["All", "Football", "Futsal", "Padel", "Basketball", "Cricket"];

function SessionsPage() {
  const [active, setActive] = useState("All");

  return (
    <div className="pb-24">
      <section className="px-5 pt-5">
        <h1 className="font-display text-3xl font-bold text-pearl">Sessions</h1>
        <p className="mt-1 text-sm text-mist">Find your game. Book a pitch. Bring barakah.</p>

        <div className="mt-4 flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
            <Search className="h-4 w-4 text-mist" />
            <input
              placeholder="Search venue, sport, host…"
              className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
            />
          </div>
          <button className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {sports.map((s) => (
            <button
              key={s}
              onClick={() => setActive(s)}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition",
                active === s
                  ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                  : "border-border bg-card text-mist hover:text-pearl"
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Map preview placeholder */}
        <div className="mt-4 flex items-center gap-3 overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-4 shadow-elegant">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-core/15">
            <MapPinned className="h-5 w-5 text-emerald-glow" />
          </div>
          <div className="flex-1">
            <p className="font-display text-sm font-bold text-pearl">View on map</p>
            <p className="text-[11px] text-mist">12 sessions within 10 km</p>
          </div>
          <button className="rounded-full bg-pearl px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
            Open
          </button>
        </div>
      </section>

      <section className="mt-6 space-y-3 px-5">
        {sessions.map((s) => (
          <SessionCard key={s.id} s={s} />
        ))}
      </section>

      {/* FAB */}
      <button className="fixed bottom-24 right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft">
        <Plus className="h-6 w-6" />
      </button>
    </div>
  );
}
