/**
 * Structural regression for PlayerAvatar:
 *  - Wrapper is aspect-square + rounded-full + overflow-hidden
 *  - Image (when present) is aspect-square + object-cover + object-center
 *  - Tier ring: elite → gold, pro → emerald, free/absent → subtle white ring
 *
 * Kept as a source-level assertion (no DOM render) so it stays fast and
 * decoupled from the identity provider wiring.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../components/identity/PlayerAvatar.tsx"),
  "utf8",
);

describe("PlayerAvatar layout invariants", () => {
  it("wrapper enforces aspect-square, rounded-full, overflow-hidden", () => {
    expect(src).toMatch(/aspect-square/);
    expect(src).toMatch(/rounded-full/);
    expect(src).toMatch(/overflow-hidden/);
  });

  it("image uses object-cover + object-center", () => {
    expect(src).toMatch(/object-cover/);
    expect(src).toMatch(/object-center/);
  });

  it("renders fallback initial when no avatarUrl", () => {
    expect(src).toMatch(/\{initial\}/);
  });

  it("applies elite gold ring", () => {
    expect(src).toMatch(/tier === "elite"[\s\S]*ring-gold/);
  });

  it("applies pro emerald ring", () => {
    expect(src).toMatch(/tier === "pro"[\s\S]*ring-emerald-400/);
  });

  it("falls back to subtle white ring when tier is missing", () => {
    expect(src).toMatch(/ring-white\/10/);
  });
});
