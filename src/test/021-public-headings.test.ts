// 021 T019 / FR-010 — exactly one h1 per rendered page, scoped to PUB-owned routes.
// /membership is COM-owned and runs after T050; its assertion moves there.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const h1s = (src: string) => src.match(/<h1[\s>]/g) ?? [];

describe("021 T019 one h1 per public page", () => {
  it("home renders exactly one h1", () => {
    expect(h1s(read("src/routes/_tabs.index.tsx"))).toHaveLength(1);
  });

  it("compete renders exactly one h1, and the sticky bar is no longer a heading", () => {
    const src = read("src/routes/compete.tsx");
    expect(h1s(src)).toHaveLength(1);
    expect(src).toContain('<p className="font-display text-sm font-bold text-pearl">{t("home.compete.label")}</p>');
  });

  it("no public route reintroduces a second h1 inside the app bar", () => {
    for (const file of ["src/routes/compete.tsx"]) {
      const src = read(file);
      const bar = src.slice(src.indexOf("sticky top-0"), src.indexOf("sticky top-0") + 400);
      expect(bar, file).not.toContain("<h1");
    }
  });
});
