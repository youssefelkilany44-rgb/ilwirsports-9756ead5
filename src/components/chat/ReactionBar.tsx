import { useState } from "react";
import { Smile } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export const REACTIONS = ["❤️", "🔥", "💪", "🤲", "✅", "😂"] as const;

export function ReactionRow({
  reactions,
  meId,
  onToggle,
}: {
  reactions: { emoji: string; user_id: string }[];
  meId: string | null;
  onToggle: (emoji: string) => void;
}) {
  if (!reactions.length) return null;
  const grouped = new Map<string, { count: number; mine: boolean }>();
  for (const r of reactions) {
    const g = grouped.get(r.emoji) ?? { count: 0, mine: false };
    g.count += 1;
    if (r.user_id === meId) g.mine = true;
    grouped.set(r.emoji, g);
  }
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {Array.from(grouped.entries()).map(([emoji, g]) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onToggle(emoji)}
          className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
            g.mine
              ? "border border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
              : "border border-border bg-card text-pearl"
          }`}
        >
          <span>{emoji}</span>
          <span className="tabular-nums">{g.count}</span>
        </button>
      ))}
    </div>
  );
}

export function EmojiPicker({
  open,
  onPick,
  onClose,
}: {
  open: boolean;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute bottom-full left-0 z-50 mb-2 flex gap-1 rounded-full border border-border bg-card px-2 py-1.5 shadow-emerald-soft">
        {REACTIONS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => {
              onPick(e);
              onClose();
            }}
            className="grid h-8 w-8 place-items-center rounded-full text-lg transition hover:bg-emerald-core/15"
          >
            {e}
          </button>
        ))}
      </div>
    </>
  );
}

export function ReactTrigger({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-mist opacity-0 transition group-hover:opacity-100"
      aria-label={t("chats.action.react")}
    >
      <Smile className="h-3.5 w-3.5" />
    </button>
  );
}

// helper hook-less state container
export function useReactionPicker() {
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  return { pickerFor, setPickerFor };
}
