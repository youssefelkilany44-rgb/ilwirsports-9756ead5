import { Link, useNavigate, type LinkProps } from "@tanstack/react-router";
import { ChevronRight, type LucideIcon } from "lucide-react";
import * as React from "react";

interface RowProps {
  icon: LucideIcon;
  label: string;
  hint?: string;
  to?: LinkProps["to"];
  onClick?: () => void;
  badge?: string;
  destructive?: boolean;
}

/** Reusable settings row — used by every section sheet. */
export function SettingsRow({ icon: Icon, label, hint, to, onClick, badge, destructive }: RowProps) {
  const navigate = useNavigate();
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <Icon className={["h-4 w-4 shrink-0", destructive ? "text-rose-300" : "text-emerald-glow"].join(" ")} />
        <span className="min-w-0">
          <span className={["block truncate text-sm", destructive ? "text-rose-200" : "text-pearl"].join(" ")}>
            {label}
          </span>
          {hint && <span className="block truncate text-[11px] text-mist">{hint}</span>}
        </span>
      </span>
      <span className="flex items-center gap-2">
        {badge && (
          <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold">
            {badge}
          </span>
        )}
        <ChevronRight className="h-4 w-4 text-mist rtl:rotate-180" />
      </span>
    </>
  );

  const cls =
    "flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-card";

  if (to) {
    // `preload={false}` sidesteps a TanStack Router intent-preload crash
    // (`_nonReactive` undefined) that was otherwise intercepting clicks.
    // The onClick fallback uses programmatic navigate so the row still works
    // even if the <a>'s default behavior is swallowed (e.g. by an extension).
    return (
      <Link
        to={to}
        preload={false}
        className={cls}
        onClick={(e) => {
          if (e.defaultPrevented) return;
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          navigate({ to: to as any });
        }}
      >
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      {content}
    </button>
  );
}

interface GroupProps {
  title: string;
  icon?: LucideIcon;
  children: React.ReactNode;
}

export function SettingsGroup({ title, icon: Icon, children }: GroupProps) {
  return (
    <section className="mt-4 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
      <header className="flex items-center gap-2 px-5 pt-4 pb-2">
        {Icon && <Icon className="h-3.5 w-3.5 text-gold" />}
        <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
          {title}
        </h2>
      </header>
      <div className="divide-y divide-border/60">{children}</div>
    </section>
  );
}
