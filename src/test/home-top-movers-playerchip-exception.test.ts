/**
 * Structural regression: HomeTopMoversRail MoverCard must keep its
 * vertical 160px card layout (avatar on top, name below, then rank/XP).
 * Documented PlayerChip exception — must not be migrated to PlayerChip.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../components/home/HomeTopMoversRail.tsx"),
  "utf8",
);

function sliceMoverCard(): string {
  const start = src.indexOf("function MoverCard");
  expect(start).toBeGreaterThan(-1);
  // Take a generous window – next top-level export starts after.
  const end = src.indexOf("export function HomeTopMoversRail");
  return src.slice(start, end > -1 ? end : undefined);
}

describe("HomeTopMoversRail MoverCard PlayerChip exception (structural)", () => {
  const card = sliceMoverCard();

  it("keeps the vertical 160px card container", () => {
    expect(card).toMatch(/w-\[160px\]/);
    expect(card).toMatch(/flex-col/);
    expect(card).toMatch(/items-center/);
  });

  it("renders AvatarTier (not PlayerChip) at the top of the card", () => {
    const avatarIdx = card.indexOf("<AvatarTier");
    const nameIdx = card.indexOf("<TierName");
    expect(avatarIdx).toBeGreaterThan(-1);
    expect(nameIdx).toBeGreaterThan(avatarIdx);
    expect(card).not.toMatch(/<PlayerChip\b/);
  });

  it("renders rank chip and XP line below the name", () => {
    const nameIdx = card.indexOf("<TierName");
    const rankIdx = card.indexOf("{m.rank}");
    const xpIdx = card.indexOf("XP");
    expect(rankIdx).toBeGreaterThan(nameIdx);
    expect(xpIdx).toBeGreaterThan(rankIdx);
  });

  it("documents the PlayerChip exception in the file", () => {
    expect(src).toMatch(/PlayerChip exception/i);
  });
});
