/**
 * Public article markdown → HTML.
 *
 * Kept out of the route so it can be tested directly. Two rules matter:
 *  - internal HTML comments (the `session-facts` markers the automation writes)
 *    are never public copy and must not render as visible text;
 *  - everything else is escaped before any tag is added, and links are limited
 *    to http(s), mailto, anchors and same-origin relative URLs.
 */

/** Removes HTML comments, including the multi-line `session-facts` block markers. */
export function stripInternalComments(md: string): string {
  return md.replace(/<!--[\s\S]*?-->/g, "");
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }) as Record<string, string>)[c]!,
  );
}

/** Allow only http(s), mailto, anchors, or same-origin relative URLs. */
function safeHref(raw: string): string {
  const url = raw.trim();
  if (/^(https?:\/\/|mailto:|#)/i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return "#";
}

export function renderMd(md: string): string {
  // Minimal safe markdown → HTML: headings, paragraphs, bold, italic, links.
  return escapeHtml(stripInternalComments(md))
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      (_m, text: string, href: string) =>
        `<a href="${escapeHtml(safeHref(href))}" rel="noopener noreferrer" target="_blank">${text}</a>`,
    )
    .split(/\n\n+/)
    .map((p) => (p.startsWith("<h") ? p : `<p>${p.replace(/\n/g, "<br/>")}</p>`))
    .join("\n");
}
