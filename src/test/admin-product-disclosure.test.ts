import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/routes/admin.store.products.tsx"), "utf8");

describe("admin product disclosure semantics", () => {
  it("uses one explicit, labelled expansion control", () => {
    expect(source).toMatch(/aria-expanded=\{expanded === p\.id\}/);
    expect(source).toMatch(/aria-controls=\{`product-details-\$\{p\.id\}`\}/);
    expect(source).toMatch(/id=\{`product-details-\$\{p\.id\}`\}/);
  });

  it("keeps row actions outside the expansion button", () => {
    const expandStart = source.indexOf('aria-controls={`product-details-${p.id}`}');
    const expandButtonEnd = source.indexOf("</button>", expandStart);
    const actions = source.indexOf("Audit SEO", expandButtonEnd);
    expect(expandButtonEnd).toBeGreaterThan(expandStart);
    expect(actions).toBeGreaterThan(expandButtonEnd);
    expect(source.slice(expandStart, expandButtonEnd)).not.toContain("Audit SEO");
  });

  it("uses real buttons for every row mutation", () => {
    const start = source.indexOf("{canEdit && (");
    const end = source.indexOf("{expanded === p.id && (", start);
    const actions = source.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(actions).not.toMatch(/<span[^>]*onClick=/);
    expect(actions.match(/type="button"/g)?.length ?? 0).toBeGreaterThanOrEqual(7);
    for (const marker of [
      "setAuditFor",
      "setDiffFor",
      "setEditing(p)",
      "archiveMut.mutate",
      "duplicateMut.mutate",
      "remove.mutate",
    ]) {
      expect(actions, marker).toContain(marker);
    }
  });
});
