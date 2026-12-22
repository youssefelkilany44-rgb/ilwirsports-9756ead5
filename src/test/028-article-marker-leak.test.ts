// 028 R028-52: internal article markers must never reach the public page.
//
// The automation writes facts between <!-- session-facts:start --> and
// <!-- session-facts:end --> and re-reads those markers to update the same
// block in place. The marker stays in body_md for idempotency; the public
// renderer strips it.
import { describe, expect, it } from "vitest";
import { renderMd, stripInternalComments } from "@/lib/article-markdown";

const MARKER_BODY = [
  "## Wednesday futsal in Cheras",
  "",
  "<!-- session-facts:start -->",
  "- 5v5 at 8pm",
  "- Court One, Cheras",
  "<!-- session-facts:end -->",
  "",
  "Book through the session page.",
].join("\n");

describe("public article rendering", () => {
  it("never shows the session-facts markers", () => {
    const html = renderMd(MARKER_BODY);
    expect(html).not.toContain("session-facts");
    expect(html).not.toContain("<!--");
    expect(html).not.toContain("&lt;!--");
  });

  it("keeps the facts the markers wrapped", () => {
    const html = renderMd(MARKER_BODY);
    expect(html).toContain("5v5 at 8pm");
    expect(html).toContain("Court One, Cheras");
    expect(html).toContain('<h2 id="wednesday-futsal-in-cheras" class="scroll-mt-28">Wednesday futsal in Cheras</h2>');
  });

  it("strips multi-line and single-line comments without eating the copy around them", () => {
    expect(stripInternalComments("a<!-- one -->b")).toBe("ab");
    expect(stripInternalComments("a\n<!--\nstart\nend\n-->\nb")).toBe("a\n\nb");
  });

  it("keeps the escaping and link rules", () => {
    expect(renderMd("<script>alert(1)</script>")).not.toContain("<script>");
    expect(renderMd("[x](javascript:alert(1))")).toContain('href="#"');
    expect(renderMd("[x](https://example.com/a)")).toContain(
      'href="https://example.com/a" rel="noopener noreferrer"',
    );
  });
});
