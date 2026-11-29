// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R150 Final Micro-Polish: Companion AM/PM Fix & Test Nudge + SessionCard Day Ink", () => {
  it("uses 24-hour clock (hour12: false) in ReminderCompanionCard TZ offset math and exposes Send test nudge", () => {
    const src = read("src/components/profile/ReminderCompanionCard.tsx");
    expect(src).toContain("hour12: false");
    expect(src).toContain("Send test nudge");
  });

  it("uses Day-safe --gold-ink and --card-glow-ink fallbacks in PremiumSessionCard and defines --card-glow-ink in .light", () => {
    const card = read("src/components/cards/PremiumSessionCard.tsx");
    expect(card).toContain('color: "var(--gold-ink, var(--gold))"');
    expect(card).toContain('color: "var(--card-glow-ink, var(--card-glow))"');
    expect(card).not.toContain('color: "var(--gold)"');
    expect(read("src/styles.css")).toContain("--card-glow-ink: var(--emerald-ink);");
  });
});
