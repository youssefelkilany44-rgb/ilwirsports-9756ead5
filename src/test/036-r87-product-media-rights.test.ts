import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Spec036 A40/A42 — unauthorized product media is never auto-rehosted on save", () => {
  const ui = readFileSync("src/routes/admin.store.products/-import-sources-panel.tsx","utf8");
  it("starts both explicit media-rights confirmations false and resets on new source", () => {
    expect(ui).toContain("const [datasetMediaRights, setDatasetMediaRights] = useState(false)");
    expect(ui).toContain("const [singleMediaRights, setSingleMediaRights] = useState(false)");
    expect(ui).toContain("setDatasetMediaRights(false)");
    expect(ui).toContain("setSingleMediaRights(false)");
  });
  it("guards branding and rehosting for BOTH dataset and individual URL imports", () => {
    expect(ui).toContain("if (pid && datasetMediaRights && Array.isArray(it.images))");
    expect(ui).toContain("if (pid && singleMediaRights)");
    expect(ui).toContain("source_media_rights_confirmed: datasetMediaRights");
    expect(ui).toContain("source_media_rights_confirmed: singleMediaRights");
    expect(ui).toContain("I own or have permission");
  });
  it("still saves only inactive editable drafts; images are optional on refusal", () => {
    expect(ui).toContain("is_active: false");
    expect(ui).toContain("Save as draft");
    expect(ui).toContain("private draft without copying source photos");
    const imp = readFileSync("src/lib/firecrawl-product-adapter.server.ts","utf8");
    expect(imp).not.toContain(".upload(");
    expect(imp).not.toContain("insertImportDraft(");
  });
});
