import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const mission = readFileSync(join(process.cwd(), "src/routes/admin.index.tsx"), "utf8");
const ukSeo = readFileSync(join(process.cwd(), "src/routes/_authenticated/admin.uk-seo.tsx"), "utf8");
const shell = readFileSync(join(process.cwd(), "src/routes/admin.tsx"), "utf8");
const store = readFileSync(join(process.cwd(), "src/routes/admin.store.tsx"), "utf8");

describe("N-series dead controls", () => {
  it("admin notification bell is a real navigation link", () => {
    expect(shell).toMatch(/to="\/admin\/notifications"/);
    expect(shell).toContain('aria-label="Open notification center"');
  });

  it("UK SEO copy does not pretend an integration exists", () => {
    expect(ukSeo).toContain("Manual watchlist");
    expect(ukSeo).toContain("no Semrush ranking feed is connected");
    expect(ukSeo).not.toContain("Awaiting Semrush");
    expect(ukSeo).not.toContain("Tracks ranking deltas");
  });

  it("Mission Control has no unreachable coming-soon scaffold", () => {
    expect(mission).not.toContain('status: "soon"');
    expect(mission).not.toContain("Coming soon");
    expect(mission).not.toContain("soon.length");
  });

  it("store publish controls require confirmation and expose failure", () => {
    expect(store).toContain("window.confirm");
    expect(store).toContain("Publish scheduled");
    expect(store).toContain("Publishing scheduled release failed");
  });
});
