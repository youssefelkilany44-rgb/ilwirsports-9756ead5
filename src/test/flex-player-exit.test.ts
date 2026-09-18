import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Flex exit-flow invariants (§10).
 *
 * There was no legitimate player exit: the only removal was the organizer
 * RLS delete. withdrawFlexEntry is the Spec-owned self-exit — it must never
 * touch another player, never rewrite played/disputed history, never invent
 * a refund, and stay idempotent.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SRC = "src/lib/flex-leagues.functions.ts";

describe("flex player exit", () => {
  it("exposes a self-only withdraw entry point", () => {
    const src = read(SRC);
    expect(src).toContain("withdrawFlexEntry");
    // Self-only: the flip is keyed to the caller's own row.
    expect(src).toMatch(/\.eq\("user_id", userId\)/);
  });

  it("voids only open matches, never played or disputed history", () => {
    const src = read(SRC);
    const fn = src.slice(src.indexOf("withdrawFlexEntry"));
    // The void filter lists exactly the open states.
    expect(fn).toMatch(/\.in\("status", \["proposed", "accepted"\]\)/);
  });

  it("is idempotent and states the no-refund truth", () => {
    const src = read(SRC);
    const fn = src.slice(src.indexOf("withdrawFlexEntry"));
    expect(fn).toMatch(/already: true/);
    expect(fn).toMatch(/forfeit|no .* refund|fees are\s+forfeited/i);
  });

  it("notifies the organizer through the registered event", () => {
    const src = read(SRC);
    expect(src).toContain("flex_player_withdrew");
    const reg = read("src/lib/notification-events.ts");
    expect(reg).toContain("flex_player_withdrew");
  });
});
