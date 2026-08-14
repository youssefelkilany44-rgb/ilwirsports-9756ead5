import { Archive, EyeOff, Trash2 } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import type { AlbumLifecycleScope } from "@/lib/gallery";

const TABS: Array<{ key: AlbumLifecycleScope; label: string; icon: React.ElementType }> = [
  { key: "active", label: "Active", icon: DiamondIcon },
  { key: "archived", label: "Archived", icon: Archive },
  { key: "hidden", label: "Hidden", icon: EyeOff },
  { key: "deleted", label: "Recently Deleted", icon: Trash2 },
];

export function AlbumLifecycleTabs({
  scope,
  onChange,
  counts,
}: {
  scope: AlbumLifecycleScope;
  onChange: (s: AlbumLifecycleScope) => void;
  counts?: Partial<Record<AlbumLifecycleScope, number>>;
}) {
  return (
    <nav
      className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 pb-2 pt-1"
      aria-label="Album lifecycle scope"
    >
      {TABS.map((t) => {
        const active = scope === t.key;
        const n = counts?.[t.key];
        const Icon = t.icon;
        const tone =
          t.key === "deleted"
            ? active
              ? "border-rose-400/60 bg-rose-500/15 text-rose-200 shadow-[0_0_0_1px_rgba(244,114,182,0.25),0_8px_24px_-12px_rgba(244,114,182,0.55)]"
              : "border-border/50 bg-card/50 text-mist hover:text-rose-200"
            : active
              ? "border-emerald-core/70 bg-emerald-core/15 text-emerald-glow shadow-[0_0_0_1px_rgba(52,211,153,0.25),0_8px_24px_-12px_rgba(52,211,153,0.55)]"
              : "border-border/50 bg-card/50 text-mist hover:border-border hover:text-pearl";
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${tone}`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{t.label}</span>
            {typeof n === "number" && n > 0 && (
              <span
                className={`ml-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-bold ${
                  active
                    ? t.key === "deleted"
                      ? "bg-rose-300/20 text-rose-100"
                      : "bg-emerald-glow/20 text-emerald-glow"
                    : "bg-card text-mist"
                }`}
              >
                {n}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
