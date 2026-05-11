import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Settings, Award, BarChart3, Image as ImageIcon, ChevronRight, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/_tabs/profile")({
  head: () => ({ meta: [{ title: "Profile — ILWIR" }] }),
  component: ProfilePage,
});

function ProfilePage() {
  const navigate = useNavigate();
  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) return toast.error(error.message);
    navigate({ to: "/login" });
  };
  return (
    <div className="pb-10">
      {/* Header */}
      <section className="relative px-5 pt-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="relative h-20 w-20 rounded-3xl bg-gradient-emerald p-[2px] shadow-emerald-soft">
              <div className="grid h-full w-full place-items-center rounded-3xl bg-onyx">
                <span className="font-display text-3xl font-bold text-pearl">A</span>
              </div>
              <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-onyx bg-gold px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-onyx">
                ILWIR+
              </span>
            </div>
            <div>
              <p className="font-display text-xl font-bold text-pearl">Adam Rahman</p>
              <p className="text-[11px] text-mist">@adam.r · Kuala Lumpur</p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
                Skill 4.2 · CM / RW
              </p>
            </div>
          </div>
          <Link to="/profile" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
            <Settings className="h-4 w-4" />
          </Link>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-pearl/85">
          Brotherhood over ego. Workrate over talent. Built to lead, raised to serve. 🇲🇾
        </p>
      </section>

      {/* Stats */}
      <section className="mx-5 mt-5 grid grid-cols-4 gap-2">
        {[
          { l: "Sessions", v: "47", tone: "emerald" as const },
          { l: "Goals", v: "62", tone: "emerald" as const },
          { l: "MVPs", v: "9", tone: "gold" as const },
          { l: "Streak", v: "21d", tone: "emerald" as const },
        ].map((s) => (
          <div
            key={s.l}
            className={
              "rounded-2xl border bg-[var(--surface-glass)] py-3 text-center backdrop-blur-xl shadow-depth-1 transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] " +
              (s.tone === "gold"
                ? "border-[var(--border-active-gold)] glow-gold-sm"
                : "border-[var(--border-active-emerald)] glow-emerald-sm")
            }
          >
            <p className={"font-display text-lg font-bold " + (s.tone === "gold" ? "text-gold" : "text-pearl")}>{s.v}</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{s.l}</p>
          </div>
        ))}
      </section>

      {/* Achievements */}
      <h2 className="mt-6 px-5 font-display text-lg font-bold text-pearl">Achievements</h2>
      <div className="mt-2 flex gap-3 overflow-x-auto px-5 pb-2">
        {[
          { name: "Cup Winner '25", grad: "bg-gradient-gold" },
          { name: "Top Scorer", grad: "bg-gradient-emerald" },
          { name: "MVP x9", grad: "bg-gradient-emerald" },
          { name: "Captain", grad: "bg-gradient-gold" },
          { name: "Iron Streak", grad: "bg-gradient-emerald" },
        ].map((a) => (
          <div key={a.name} className="flex w-20 shrink-0 flex-col items-center gap-1.5">
            <div className={`grid h-16 w-16 place-items-center rounded-2xl ${a.grad} shadow-elegant`}>
              <Award className="h-7 w-7 text-onyx" />
            </div>
            <p className="text-center text-[10px] uppercase tracking-[0.18em] text-mist">{a.name}</p>
          </div>
        ))}
      </div>

      {/* Quick links */}
      <section className="mx-5 mt-4 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-elegant">
        {[
          { icon: BarChart3, label: "Match history", value: "47 played", to: null as null | "/gallery" },
          { icon: ImageIcon, label: "Gallery", value: "Albums & media", to: "/gallery" as const },
          { icon: Award, label: "ILWIR+ membership", value: "Active", to: null },
        ].map((row) => {
          const inner = (
            <>
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15">
                <row.icon className="h-4 w-4 text-emerald-glow" />
              </div>
              <div className="flex-1">
                <p className="font-display text-sm font-semibold text-pearl">{row.label}</p>
                <p className="text-[11px] text-mist">{row.value}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-mist" />
            </>
          );
          return row.to ? (
            <Link key={row.label} to={row.to} className="flex w-full items-center gap-3 px-4 py-4 text-left">
              {inner}
            </Link>
          ) : (
            <button key={row.label} className="flex w-full items-center gap-3 px-4 py-4 text-left">
              {inner}
            </button>
          );
        })}
      </section>

      <div className="mx-5 mt-4">
        <button
          onClick={signOut}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-3.5 font-display text-sm font-semibold uppercase tracking-[0.2em] text-mist hover:text-pearl"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );
}
