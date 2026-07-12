/**
 * Centered system message row used for joined/created/welcome/host events
 * (lock / unlock / end / cancellation). The first line is the heading, the
 * remaining lines are body copy. An optional timestamp anchors the entry as
 * a durable audit trail.
 *
 * Renders no entrance animation — system rows are part of the chat audit
 * trail and must read instantly on screen, including for users with
 * reduced-motion preferences.
 */
function formatStamp(createdAt: string | null | undefined): string | null {
  if (!createdAt) return null;
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  try {
    return sameDay
      ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true })
      : d.toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
  } catch {
    return d.toISOString();
  }
}

export function SystemRow({ body, createdAt }: { body: string | null; createdAt?: string | null }) {
  const lines = (body ?? "").split("\n");
  const heading = lines[0] ?? "";
  const rest = lines.slice(1).join("\n").trim();
  const stamp = formatStamp(createdAt);
  return (
    <div className="my-2 flex justify-center px-2">
      <div className="w-full max-w-sm rounded-2xl border border-emerald-core/30 bg-gradient-onyx px-4 py-3 text-center shadow-emerald-soft">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
          {heading}
        </p>
        {rest && (
          <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-pearl">
            {rest}
          </p>
        )}
        {stamp && (
          <p
            className="mt-1.5 text-[10px] uppercase tracking-[0.18em] text-mist/70"
            title={createdAt ?? undefined}
          >
            {stamp}
          </p>
        )}
      </div>
    </div>
  );
}
