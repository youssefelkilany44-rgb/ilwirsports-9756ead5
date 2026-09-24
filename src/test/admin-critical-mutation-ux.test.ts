import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const shipping = readFileSync(join(process.cwd(), "src/routes/admin.shipping.tsx"), "utf8");
const store = readFileSync(join(process.cwd(), "src/routes/admin.store.tsx"), "utf8");
const offerFiles = [
  "admin.store.offers/-tiers-section.tsx",
  "admin.store.offers/-banner-section.tsx",
  "admin.store.offers/-gwp-section.tsx",
].map((path) => [path, readFileSync(join(process.cwd(), "src/routes", path), "utf8")] as const);

describe("critical admin mutation failure UX", () => {
  it("shipping Edit only loads the form; explicit Save performs the write", () => {
    expect(shipping).toMatch(/onClick=\{\(\)\s*=>\s*setDraft\(/);
    expect(shipping).not.toContain("onDoubleClick");
    const editIndex = shipping.indexOf('title="Edit"');
    const editBlock = shipping.slice(Math.max(0, editIndex - 900), editIndex + 100);
    expect(editBlock).not.toContain("save.mutate");
    expect(shipping).toMatch(/onClick=\{\(\)\s*=>\s*save\.mutate\(draft\)\}/);
  });

  it("shipping exposes query failure and retry instead of a false empty list", () => {
    expect(shipping).toContain("isError");
    expect(shipping).toContain("refetch");
    expect(shipping).toContain("Shipping rates could not be loaded");
  });

  it("scheduled publishing requires an explicit operator confirmation", () => {
    const index = store.indexOf("Publish scheduled");
    const window = store.slice(Math.max(0, index - 1200), index + 200);
    expect(window).toContain("window.confirm");
    expect(window).toContain("publishNowMut.mutate");
  });

  it.each(offerFiles)("%s reports delete failure and keeps retry available", (_path, src) => {
    const index = src.indexOf("const delMut = useMutation");
    const block = src.slice(index, index + 650);
    expect(block).toContain("onError");
    expect(block).toMatch(/toast\.error\(/);
  });
});
