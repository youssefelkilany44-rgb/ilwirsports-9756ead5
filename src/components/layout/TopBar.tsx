import { Link } from "@tanstack/react-router";
import { Bell, Sparkles } from "lucide-react";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

export function TopBar() {
  const { barakah, toggleBarakah } = useApp();

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border/60 bg-background/70 px-5 py-3 backdrop-blur-xl">
      <Link to="/" className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-emerald shadow-emerald-soft">
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </div>
        <div className="leading-none">
          <p className="font-display text-[15px] font-bold tracking-[0.18em] text-pearl">
            ILWIR
          </p>
          <p className="text-[9px] uppercase tracking-[0.3em] text-mist">No Ego. Just ILWIR.</p>
        </div>
      </Link>

      <div className="flex items-center gap-2">
        <button
          onClick={toggleBarakah}
          aria-pressed={barakah}
          className={cn(
            "group flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] transition",
            barakah
              ? "border-gold/50 bg-gold/10 text-gold shadow-gold-soft"
              : "border-border bg-card/50 text-mist hover:text-pearl"
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Barakah
        </button>
        <button
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/50 text-mist transition hover:text-pearl"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute mt-[-22px] ml-[18px] h-2 w-2 rounded-full bg-emerald-core" />
        </button>
      </div>
    </header>
  );
}
