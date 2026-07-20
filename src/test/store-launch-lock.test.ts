import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("ILWIR Home Kit launch lock", () => {
  it("limits public catalog and PDP access to the launch product", () => {
    const source = read("src/lib/store.functions.ts");
    expect(source).toContain('.eq("slug", "ilwir-home-kit")');
    expect(source).toContain('if (data.slug !== "ilwir-home-kit")');
    expect(source).toContain("related: []");
  });

  it("does not let frozen homepage content or reward products leak into launch", () => {
    const publicSource = read("src/lib/store-public.functions.ts");
    const storefront = read("src/components/store/Storefront.tsx");
    expect(publicSource).toContain("stale frozen versions must not revive old catalog content");
    expect(publicSource).toContain("return { sections: [], collections: [] }");
    expect(storefront).not.toContain("<RewardLadder");
  });

  it("counts only paid campaign-eligible package buyers", () => {
    const source = read("src/lib/store.functions.ts");
    expect(source).toContain('.eq("campaign_eligible", true)');
    expect(source).toContain('.in("status", ["paid", "shipped", "delivered"])');
    expect(source).toContain("FOUNDING_LIMIT = 30");
    expect(source).toContain('FOUNDING_CLOSES_AT = "2026-08-31T23:59:59+08:00"');
  });

  it("retires old published homepage content without deleting it", () => {
    const migration = read("supabase/migrations/20260720144500_ilwir_home_kit_storefront_lock.sql");
    expect(migration).toContain("set status = 'draft'");
    expect(migration).toContain("set active_version_id = null");
    expect(migration).not.toMatch(/delete\s+from/i);
  });

  it("ships optimized Home Kit media while retaining source masters", () => {
    const mediaMigration = read("supabase/migrations/20260720153000_ilwir_home_kit_webp_media.sql");
    expect(mediaMigration).toContain("replace(url, '.png', '.webp')");
    for (const name of [
      "signal-jersey",
      "match-kit",
      "complete-player-system",
      "system-accessories",
    ]) {
      expect(fs.existsSync(path.join(root, `public/store/ilwir-home-kit/${name}.webp`))).toBe(true);
      expect(fs.existsSync(path.join(root, `public/store/ilwir-home-kit/${name}.png`))).toBe(true);
    }
  });
});
