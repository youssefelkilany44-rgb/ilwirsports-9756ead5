/**
 * Public event description — server-rendered /session/:slug metadata.
 * Distinct recurring events must not all inherit the same host/venue copy.
 * Only use facts actually present in the public preview; never invent fees.
 */
export function buildSessionMetaDescription(p: {
  sportName?: string | null;
  venueName?: string | null;
  hostName?: string | null;
  description?: string | null;
  startAt?: string | null;
} | null): string {
  if (!p) return "Explore a public sports session on ILWIR SPORTS. Check the details before joining.";
  const sport = p.sportName?.trim() || "Sports session";
  const venue = p.venueName?.trim() ? ` at ${p.venueName.trim()}` : "";
  let when = "";
  if (p.startAt) {
    const date = new Date(p.startAt);
    if (!Number.isNaN(date.getTime())) {
      when = ` on ${new Intl.DateTimeFormat("en-MY", {
        timeZone: "Asia/Kuala_Lumpur",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(date)} MYT`;
    }
  }
  const details = p.description?.trim()
    || (p.hostName?.trim() ? `Hosted by ${p.hostName.trim()}.` : "See current entry requirements and availability.");
  return `${sport}${venue}${when}. ${details}`.slice(0, 160);
}
