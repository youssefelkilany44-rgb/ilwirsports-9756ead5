/**
 * WhatsApp-style reaction pill that hugs the bottom-outer corner of a chat
 * bubble. Absolutely positioned so it does NOT push bubble height; the
 * parent ChatBubble adds extra bottom margin when reactions are present so
 * the next row doesn't collide on 375px mobile.
 *
 * Tap the pill: toggles your reaction off (re-uses existing one-per-user
 * toggle logic from the route). Long-press is handled by the parent bubble
 * to open the full emoji picker.
 */
import { useMemo } from "react";
import { useI18n } from "@/lib/i18n";

export type ReactionLite = { emoji: string; user_id: string };

export function ReactionPill({
  reactions,
  meId,
  mine,
  onToggle,
}: {
  reactions: ReactionLite[];
  meId: string | null;
  mine: boolean;
  onToggle: (emoji: string) => void;
}) {
  const { t } = useI18n();
  const grouped = useMemo(() => {
    const map = new Map<string, { count: number; mine: boolean }>();
    for (const r of reactions) {
      const g = map.get(r.emoji) ?? { count: 0, mine: false };
      g.count += 1;
      if (r.user_id === meId) g.mine = true;
      map.set(r.emoji, g);
    }
    return Array.from(map.entries());
  }, [reactions, meId]);

  if (grouped.length === 0) return null;

  const total = reactions.length;
  // Position: own messages on the right edge (bubble bottom-left so the pill
  // sits outside-right); others' messages on the left edge.
  return (
    <div
      className={`absolute z-10 flex items-center gap-0.5 rounded-full border border-white/15 bg-onyx/95 px-1.5 py-[2px] shadow-[0_4px_12px_-2px_rgba(0,0,0,0.6)] backdrop-blur-md ${
        mine ? "-bottom-2 right-2" : "-bottom-2 left-2"
      }`}
    >
      {grouped.slice(0, 3).map(([emoji, g]) => (
        <button
          key={emoji}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(emoji);
          }}
          className={`flex items-center gap-0.5 rounded-full px-1 text-[11px] leading-none transition-colors ${
            g.mine ? "text-emerald-glow" : "text-pearl"
          }`}
          aria-label={t("chats.reaction.label", { emoji, count: g.count })}
        >
          <span>{emoji}</span>
        </button>
      ))}
      {total > 1 && (
        <span className="px-0.5 text-[10px] font-semibold tabular-nums text-pearl/90">{total}</span>
      )}
    </div>
  );
}
