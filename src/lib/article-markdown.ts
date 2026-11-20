/**
 * Safe public article Markdown. Used by CMS articles and public review recaps.
 * HTML is always escaped before limited, semantic Markdown is introduced.
 * Preserve author-owned text; presentation never writes back to the CMS.
 */
export function stripInternalComments(md: string): string {
  return md.replace(/<!--[\s\S]*?-->/g, "");
}

/**
 * The CMS page already renders the article title as its only page H1.
 * Do not visually repeat an identical leading Markdown H1 below the hero;
 * leave the original saved body untouched and preserve any different heading.
 */
export function withoutRepeatedArticleTitle(md: string, articleTitle: string): string {
  const lines = md.split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim().length > 0);
  if (first < 0 || first > 1) return md;
  const match = lines[first].match(/^#\s+(.+?)\s*#*\s*$/);
  if (!match) return md;
  const normalized = (value: string) =>
    value.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  if (normalized(match[1]) !== normalized(articleTitle)) return md;
  lines.splice(first, 1);
  return lines.join("\n").replace(/^\n+/, "");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>\"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function safeHref(raw: string): string {
  const value = raw.trim();
  if (/^(https?:\/\/|mailto:|#)/i.test(value)) return value;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return "#";
}

function inlineMd(source: string): string {
  return escapeHtml(source)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) =>
      `<a href="${escapeHtml(safeHref(href))}" rel="noopener noreferrer" target="_blank">${label}</a>`);
}

const headingRe = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const bulletRe = /^\s{0,3}[-*+]\s+(.+)$/;
const orderedRe = /^\s{0,3}\d+[.)]\s+(.+)$/;
const quoteRe = /^\s{0,3}>\s?(.*)$/;
const dividerRe = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** Render headings, paragraphs, semantic lists and quotations without raw HTML. */
export function renderMd(md: string, options: { documentHasTitleH1?: boolean } = {}): string {
  const lines = stripInternalComments(md).replace(/\r\n?/g, "\n").split("\n");
  // The public article shell already renders its title as the document H1.
  // Keep every author-owned heading, but demote heading levels ONLY when this
  // body contains its own Markdown H1. A body starting at H2 stays untouched.
  const headingOffset = options.documentHasTitleH1 && lines.some((line) => /^ {0,3}#\s+/.test(line)) ? 1 : 0;
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inlineMd(paragraph.join(" ").trim())}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((item) => `<li>${inlineMd(item)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) out.push(`<blockquote><p>${inlineMd(quote.join(" ").trim())}</p></blockquote>`);
    quote = [];
  };
  const flushAll = () => { flushParagraph(); flushList(); flushQuote(); };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushAll(); continue; }
    const heading = raw.match(headingRe);
    if (heading) {
      flushAll();
      const level = Math.min(6, heading[1].length + headingOffset);
      out.push(`<h${level}>${inlineMd(heading[2])}</h${level}>`);
      continue;
    }
    if (dividerRe.test(raw)) { flushAll(); out.push("<hr />"); continue; }
    const bullet = raw.match(bulletRe);
    const ordered = bullet ? null : raw.match(orderedRe);
    if (bullet || ordered) {
      flushParagraph(); flushQuote();
      const tag = bullet ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push((bullet ?? ordered)![1].trim());
      continue;
    }
    const quoted = raw.match(quoteRe);
    if (quoted) {
      flushParagraph(); flushList();
      quote.push(quoted[1]);
      continue;
    }
    flushList(); flushQuote();
    paragraph.push(line);
  }
  flushAll();
  return out.join("\n");
}
