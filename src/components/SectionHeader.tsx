import { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function SectionHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between px-5 pb-3 pt-6">
      <div>
        {eyebrow && (
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {eyebrow}
          </p>
        )}
        <h2 className="font-display text-xl font-bold text-pearl">{title}</h2>
      </div>
      {action ?? (
        // "See all" repeated down a page is meaningless to a screen reader
        // rattling through the button list, so name it after its own section.
        <button
          type="button"
          aria-label={`See all ${title}`}
          className="flex items-center gap-0.5 text-[11px] font-medium uppercase tracking-[0.2em] text-mist hover:text-pearl"
        >
          See all <ChevronRight className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
