/**
 * <UpdatedBadge /> — static "Updated <relative>" label for cards and
 * detail pages. No animation (project motion policy). Adds machine-
 * readable <time dateTime> so crawlers see a content-freshness signal.
 */
interface Props {
  date: string | Date | null | undefined;
  prefix?: string;
  className?: string;
}

function format(d: Date): string {
  const now = Date.now();
  const diff = now - d.getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  if (day < 30) return `${Math.floor(day / 7)}w ago`;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function UpdatedBadge({ date, prefix = "Updated", className = "" }: Props) {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist ${className}`}
    >
      {prefix}{" "}
      <time dateTime={d.toISOString()} className="text-mist">
        {format(d)}
      </time>
    </span>
  );
}
