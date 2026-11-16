export function supportInboxSummary(open: number | null, unread: number | null): string {
  if (unread !== null && unread > 0)
    return `${unread} unread ${unread === 1 ? "conversation" : "conversations"}`;
  if (open !== null && open > 0)
    return `${open} open ${open === 1 ? "conversation" : "conversations"} · All read`;
  if (open === 0) return "No open conversations";
  return "Open staff support inbox";
}
