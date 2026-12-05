import { describe, expect, it } from "vitest";
import { calculateStreakMechanic, streakSentence } from "@/lib/streak-mechanic";
import { localizedPartLabel, localizedPartValue } from "@/lib/input-display-i18n";
import { translate } from "@/lib/i18n";

describe("streak sentences carry i18n keys", () => {
  const now = new Date("2026-12-05T04:00:00Z");
  it("inactive free user", () => {
    const r = calculateStreakMechanic({ current_days: 0, longest_days: 0, now });
    expect(r.what_protects_msg?.key).toBe("sk.p.inactiveHas");
    expect(r.what_breaks_msg?.key).toBe("sk.b.inactive");
    expect(r.what_protects_it).toContain("streak freeze");
  });
  it("falls back to English when the key is unresolved", () => {
    expect(streakSentence({ key: "sk.nope" }, "English text", (k) => k)).toBe("English text");
    expect(streakSentence(undefined, "English text", (k) => k)).toBe("English text");
    expect(streakSentence({ key: "sk.x" }, "fb", () => "translated")).toBe("translated");
  });
});

describe("customer input display parts", () => {
  const t = (k: string) => (k === "sk.in.printedName" ? "PRINTED" : k === "store.kit.mode.name_number" ? "NN" : k);
  it("maps known ids and keeps unknown English", () => {
    expect(localizedPartLabel({ id: "printed_name", label: "Printed player name" }, t)).toBe("PRINTED");
    expect(localizedPartLabel({ id: "player_number", label: "Player number" }, t)).toBe("Player number");
    expect(localizedPartValue({ id: "personalization_mode", value: "Name + number" }, t)).toBe("NN");
    expect(localizedPartValue({ id: "printed_name", value: "QA TEST" }, t)).toBe("QA TEST");
  });
});
