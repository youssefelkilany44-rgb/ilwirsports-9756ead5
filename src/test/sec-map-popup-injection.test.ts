/**
 * Security: map popup content injection (stored XSS via OpenStreetMap tags).
 *
 * Anyone can edit OSM data; the mosque/surau pins come from Overpass and were
 * interpolated raw into popup HTML passed to maplibregl.Popup.setHTML, which
 * inserts the markup into the DOM. A crafted `level` (or `name`) tag could run
 * script in a visitor's session.
 *
 * This suite pins the escaping helper and the component-side call sites so a
 * refactor that drops the escaping fails loudly.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { escapeHtml } from "@/lib/escape-html";

const COMPONENT = readFileSync(
  resolve(process.cwd(), "src/components/map/IlwirLuxuryMap.tsx"),
  "utf8",
);

describe("escapeHtml", () => {
  it("escapes all HTML-significant characters", () => {
    expect(escapeHtml(`<img src=x onerror="alert('xss')">`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;",
    );
  });

  it("escapes ampersands first so existing entities are not double-decoded", () => {
    expect(escapeHtml("a & b <c>")).toBe("a &amp; b &lt;c&gt;");
  });

  it("neutralizes an attribute-breakout payload in a level tag", () => {
    const level = `1"><script>alert(document.domain)</script>`;
    expect(escapeHtml(level)).not.toContain("<script>");
    expect(escapeHtml(level)).toBe(
      "1&quot;&gt;&lt;script&gt;alert(document.domain)&lt;/script&gt;",
    );
  });
});

describe("IlwirLuxuryMap prayer-pin popup", () => {
  it("escapes the OSM level tag before interpolation", () => {
    expect(COMPONENT).toContain("escapeHtml(pin.level)");
    expect(COMPONENT).not.toContain("` · Level ${pin.level}`");
  });

  it("escapes the OSM name before interpolation", () => {
    expect(COMPONENT).toContain("escapeHtml(pin.name)");
    expect(COMPONENT).not.toContain("${pin.name.replace(");
  });

  it("imports the shared escapeHtml helper", () => {
    expect(COMPONENT).toContain(
      'import { escapeHtml } from "@/lib/escape-html";',
    );
  });
});
