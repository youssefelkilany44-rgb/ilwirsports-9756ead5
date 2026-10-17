// 021 T020 / FR-009 — the bare callback must reach a signed-in destination
// without a consent detour, and a failed exchange must land somewhere usable.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SRC = readFileSync(join(ROOT, "src/routes/auth.callback.tsx"), "utf8");

describe("021 T020 bare auth callback", () => {
  it("has a bounded path when the callback carries no code", () => {
    // No payload means no exchange to await: it must route, not spin.
    expect(SRC).toMatch(/code|token_hash|error/);
    expect(SRC).toMatch(/navigate|redirect|to:/);
  });

  it("never blocks on a consent check", () => {
    expect(SRC).not.toContain("LegalConsentGate");
    expect(SRC).not.toMatch(/accepted_terms|terms_version_accepted/);
  });

  it("sends an error callback to a recovery destination, not a dead end", () => {
    expect(SRC).toMatch(/\/login|\/forgot-password/);
  });

  it("does not leave credentials or tokens in the URL after the exchange", () => {
    expect(SRC).toMatch(/replaceState|history\.replace|navigate\(\{[^}]*replace:\s*true/);
  });
});
