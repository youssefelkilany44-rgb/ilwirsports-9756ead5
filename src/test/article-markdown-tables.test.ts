import { describe, expect, it } from "vitest";
import { renderMd } from "@/lib/article-markdown";

const TABLE = [
  "Intro paragraph.",
  "",
  "| Incident | Standard Pickup Rule | Common Friction Point |",
  "| :--- | :---: | ---: |",
  "| Travel | **Ball** to defence | [guide](/blog/x) |",
  "| Foul \\| reach | Check ball |",
  "",
  "After paragraph.",
].join("\n");

describe("article markdown: GFM tables", () => {
  it("renders header, alignment and body rows inside a scrollable wrapper", () => {
    const html = renderMd(TABLE);
    expect(html).toContain('<div class="ilwir-reading-table"');
    expect(html).toContain('<th scope="col" style="text-align:left">Incident</th>');
    expect(html).toContain('<th scope="col" style="text-align:center">Standard Pickup Rule</th>');
    expect(html).toContain('<th scope="col" style="text-align:right">Common Friction Point</th>');
    expect(html).toContain("<strong>Ball</strong> to defence");
    expect(html).toContain('<a href="/blog/x"');
    // escaped pipe stays text; short row is padded to the header width
    expect(html).toContain('<td style="text-align:left">Foul | reach</td>');
    expect(html.match(/<tr>/g)).toHaveLength(3);
    expect(html.match(/<td/g)).toHaveLength(6);
    expect(html).not.toContain(":---");
    expect(html).toContain("<p>Intro paragraph.</p>");
    expect(html).toContain("<p>After paragraph.</p>");
  });

  it("escapes HTML inside cells", () => {
    const html = renderMd("| a | b |\n|---|---|\n| <script>x</script> | 1 |");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("leaves non-table pipes, dividers and other blocks unchanged", () => {
    expect(renderMd("Use a | b here\n\nnext")).toBe("<p>Use a | b here</p>\n<p>next</p>");
    expect(renderMd("Title line\n---\ntext")).not.toContain("<table");
    expect(renderMd("| a | b |\n|---|\n| 1 | 2 |")).not.toContain("<table");
    const html = renderMd("## Head\n\n- one\n- two\n\n**bold** [l](https://e.com)\n\n> quote");
    expect(html).toContain('<h2 id="head" class="scroll-mt-28">Head</h2>');
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<blockquote>");
  });
});
