/** Format a date for a sticky DM header: Today / Yesterday / "Mon, 5 Jun" / "5 Jun 2025". */
export function formatDmDateHeader(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Key by local YYYY-MM-DD for grouping. */
export function dmDayKey(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Full timestamp for the long-press tooltip. */
export function formatDmFullTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Compact timestamp for inbox rows. Future values are deliberately explicit:
 * a client or clock defect must never look like an old message.
 */
export function formatDmTimestamp(
  value: string | Date | null | undefined,
  now: Date = new Date(),
): string {
  const d = value instanceof Date ? value : value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "";

  const diffMs = d.getTime() - now.getTime();
  if (diffMs > 0) {
    if (diffMs < 60_000) return "in <1m";
    if (diffMs < 3_600_000) return `in ${Math.ceil(diffMs / 60_000)}m`;
    if (diffMs < 86_400_000) return `in ${Math.ceil(diffMs / 3_600_000)}h`;
    return `in ${Math.ceil(diffMs / 86_400_000)}d`;
  }

  const absMs = Math.abs(diffMs);
  if (absMs < 60_000) return "now";
  if (absMs < 3_600_000) return `${Math.round(absMs / 60_000)}m`;
  if (absMs < 86_400_000) return `${Math.round(absMs / 3_600_000)}h`;
  const days = Math.round(absMs / 86_400_000);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" });
}
