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
const tableDelimiterRe = /^\s{0,3}\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** Split one GFM table row into trimmed cells; `\\|` is a literal pipe. */
function tableCells(row: string): string[] {
  let text = row.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  return text.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

type TableAlign = "left" | "center" | "right" | null;

/** GFM table: header row, delimiter row, body rows. Cells go through inlineMd, so HTML stays escaped. */
function renderTable(header: string[], aligns: TableAlign[], rows: string[][]): string {
  const attr = (i: number) => (aligns[i] ? ` style="text-align:${aligns[i]}"` : "");
  const head = header.map((cell, i) => `<th scope="col"${attr(i)}>${inlineMd(cell)}</th>`).join("");
  const body = rows
    .map((cells) => `<tr>${header.map((_h, i) => `<td${attr(i)}>${inlineMd(cells[i] ?? "")}</td>`).join("")}</tr>`)
    .join("");
  // The wrapper scrolls horizontally so a wide table never widens the page.
  return `<div class="ilwir-reading-table" role="region" aria-label="Table" tabindex="0"><table><thead><tr>${head}</tr></thead>${body ? `<tbody>${body}</tbody>` : ""}</table></div>`;
}

/** Heading text with inline Markdown and any HTML removed, for the anchor. */
export function headingPlainText(source: string): string {
  return source
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Anchor for a heading, GitHub style: lower case, punctuation dropped, spaces
 * to hyphens, letters of any script kept so a Chinese heading still gets an
 * anchor. Until 22 Dec 2026 no heading carried an id at all, so no #fragment on
 * the site could land anywhere.
 */
export function headingSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Render headings, paragraphs, semantic lists and quotations without raw HTML. */
export function renderMd(md: string, options: { documentHasTitleH1?: boolean } = {}): string {
  const lines = stripInternalComments(md).replace(/\r\n?/g, "\n").split("\n");
  // The public article shell already renders its title as the document H1.
  // Keep every author-owned heading, but demote heading levels ONLY when this
  // body contains its own Markdown H1. A body starting at H2 stays untouched.
  const headingOffset = options.documentHasTitleH1 && lines.some((line) => /^ {0,3}#\s+/.test(line)) ? 1 : 0;
  // Every heading gets its own anchor, and an alias for the part of the title
  // before a colon: a reader linking "#double-touch" expects the section called
  // "The double touch: why the one-two fails". Ids are unique per document.
  const usedHeadingIds = new Set<string>();
  const claimHeadingId = (base: string): string => {
    const slug = base || "section";
    let id = slug;
    let n = 2;
    while (usedHeadingIds.has(id)) {
      id = `${slug}-${n}`;
      n += 1;
    }
    usedHeadingIds.add(id);
    return id;
  };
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

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const line = raw.trim();
    if (!line) { flushAll(); continue; }
    const delimiter = lines[index + 1];
    if (line.includes("|") && delimiter !== undefined && delimiter.includes("-") && tableDelimiterRe.test(delimiter)) {
      const header = tableCells(line);
      const marks = tableCells(delimiter);
      // GFM: the delimiter row must have exactly as many cells as the header.
      if (header.length === marks.length && (header.length > 1 || line.startsWith("|"))) {
        flushAll();
        const aligns = marks.map((mark): TableAlign =>
          mark.startsWith(":") && mark.endsWith(":") ? "center" : mark.endsWith(":") ? "right" : mark.startsWith(":") ? "left" : null);
        const rows: string[][] = [];
        index += 2;
        while (index < lines.length) {
          const next = lines[index];
          if (!next.trim() || !next.includes("|") || headingRe.test(next) || quoteRe.test(next)) break;
          rows.push(tableCells(next));
          index += 1;
        }
        index -= 1;
        out.push(renderTable(header, aligns, rows));
        continue;
      }
    }
    const heading = raw.match(headingRe);
    if (heading) {
      flushAll();
      const level = Math.min(6, heading[1].length + headingOffset);
      const text = headingPlainText(heading[2]);
      const id = claimHeadingId(headingSlug(text));
      const cut = text.search(/[:\u2013\u2014]/);
      const head = cut > 0
        ? headingSlug(text.slice(0, cut).replace(/^(the|a|an)\s+/i, ""))
        : "";
      const alias = head && head !== id && !usedHeadingIds.has(head) ? head : "";
      if (alias) usedHeadingIds.add(alias);
      out.push(
        `${alias ? `<span id="${alias}" aria-hidden="true"></span>` : ""}<h${level} id="${id}" class="scroll-mt-28">${inlineMd(heading[2])}</h${level}>`,
      );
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
