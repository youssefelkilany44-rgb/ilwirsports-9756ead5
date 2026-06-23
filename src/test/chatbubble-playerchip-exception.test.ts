/**
 * Structural regression: ChatBubble must keep its bespoke avatar-gutter
 * layout (documented PlayerChip exception). The w-9 gutter and the
 * per-user userColor() name line above the bubble column must remain.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../components/chat/ChatBubble.tsx"),
  "utf8",
);

describe("ChatBubble PlayerChip exception (structural)", () => {
  it("keeps the fixed w-9 avatar gutter", () => {
    expect(src).toMatch(/className="w-9 shrink-0"/);
  });

  it("renders AvatarTier inside the gutter (not PlayerChip)", () => {
    expect(src).toMatch(/<AvatarTier\b/);
    expect(src).not.toMatch(/<PlayerChip\b/);
  });

  it("renders the name line with per-user userColor() above the bubble", () => {
    expect(src).toMatch(/userColor\(msg\.user_id\)/);
    expect(src).toMatch(/<TierName\b/);
  });

  it("documents the PlayerChip exception in the file", () => {
    expect(src).toMatch(/PlayerChip exception/i);
  });
});
