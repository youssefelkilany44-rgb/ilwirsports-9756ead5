/**
 * Centered "Today" / "Yesterday" / date chip that separates message groups
 * by day. Shared across DM, session, and (future) club chats.
 */
import { useI18n } from "@/lib/i18n";

export function DateDivider({ label }: { label: string }) {
  const { t } = useI18n();
  return (
    <div className="my-3 flex items-center justify-center">
      <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist ring-1 ring-white/10">
        {label.startsWith("chats.date.") ? t(label) : label}
      </span>
    </div>
  );
}

export function isSameLocalDay(a: string, b: string): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (isSameLocalDay(iso, today.toISOString())) return "chats.date.today";
  if (isSameLocalDay(iso, yesterday.toISOString())) return "chats.date.yesterday";
  const sameYear = d.getFullYear() === today.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}
