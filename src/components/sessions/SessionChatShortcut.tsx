import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function SessionChatShortcut({ sessionId, unread }: { sessionId: string; unread?: number }) {
  const { t } = useI18n();
  return (
    <Link
      to="/sessions/$sessionId/chat"
      params={{ sessionId }}
      onClick={(e) => e.stopPropagation()}
      aria-label={
        unread
          ? t("sessions.chat.openUnread", { count: unread })
          : t("sessions.chat.open")
      }
      className="relative inline-grid h-9 w-9 place-items-center rounded-full border border-emerald-core/40 bg-onyx/80 text-emerald-glow backdrop-blur transition active:scale-95 hover:border-emerald-core"
    >
      <MessageCircle className="h-4 w-4" />
      {unread ? (
        <span className="absolute -right-1 -top-1 inline-grid h-4 min-w-4 place-items-center rounded-full bg-[var(--emerald-glow)] px-1 text-[9px] font-bold text-onyx">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
