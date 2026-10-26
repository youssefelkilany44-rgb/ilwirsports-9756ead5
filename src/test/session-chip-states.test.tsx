import { describe, expect, it } from "vitest";
import { buildSessionChips, toSessionChipInput, type SessionChipInput } from "@/components/sessions/SessionChips";

describe("session chip source states", () => {
  it("pins the null-backed default chips to explicit source fields", () => {
    const input = toSessionChipInput({});
    const sourceFieldByChip: Record<string, keyof SessionChipInput> = {
      "access:open": "access",
      "pay:free": "fee_cents",
      "skill:all": "min_skill",
      "gen:any": "gender",
    };
    const chips = buildSessionChips(input);

    expect(input).toMatchObject({ access: null, fee_cents: null, min_skill: null, gender: null });
    expect(chips.map((chip) => chip.key)).toEqual(Object.keys(sourceFieldByChip));

    for (const chip of chips) {
      const field = sourceFieldByChip[chip.key];
      expect(field, `${chip.key} must have a pinned source field`).toBeDefined();
      expect(Object.prototype.hasOwnProperty.call(input, field)).toBe(true);
      expect(input[field]).toBeNull();
    }
  });

  it("maps every emitted chip in a populated session fixture to its source field", () => {
    const input = toSessionChipInput({
      sports: { name: "Football" },
      access: "private",
      joins_locked: false,
      venue_type: "indoor",
      fee_cents: 1250,
      currency: "MYR",
      payment_mode: "venue",
      status: "completed",
      game_template: "casual",
      play_format: "5-a-side",
      min_skill: "beginner",
      gender: "male",
      include_host: true,
      verified_only: true,
      photographer: true,
      videographer: true,
      mvp_enabled: true,
      xp_enabled: true,
      barakah_mode: true,
      ai_moderated: true,
      prayer_break: true,
      recurrence_rule: "FREQ=DAILY",
      tags: ["host-note"],
      sport_settings: null,
    });
    const sourceFieldsByChip: Record<string, Array<keyof SessionChipInput>> = {
      "sport:Football": ["sport"],
      "access:private": ["access"],
      "venue:indoor": ["venue_type"],
      "pay:MYR:1250": ["fee_cents", "currency"],
      "pay:venue": ["payment_mode"],
      "stat:completed": ["status"],
      "fmt:5-a-side": ["play_format"],
      "tmpl:casual": ["game_template"],
      "skill:beginner": ["min_skill"],
      "gen:m": ["gender"],
      "x:host": ["include_host"],
      "x:verified": ["verified_only"],
      "x:photo": ["photographer"],
      "x:video": ["videographer"],
      "x:mvp": ["mvp_enabled"],
      "x:xp": ["xp_enabled"],
      "x:barakah": ["barakah_mode"],
      "x:ai": ["ai_moderated"],
      "x:prayer": ["prayer_break"],
      "x:recurrence": ["recurrence_rule"],
      "tag:host-note": ["tags"],
    };
    const chips = buildSessionChips(input);

    expect(chips.map((chip) => chip.key)).toEqual(Object.keys(sourceFieldsByChip));
    for (const chip of chips) {
      const fields = sourceFieldsByChip[chip.key];
      expect(fields, `${chip.key} must have a pinned source field`).toBeDefined();
      for (const field of fields) {
        expect(Object.prototype.hasOwnProperty.call(input, field), `${chip.key} must use ${field}`).toBe(true);
      }
    }
  });
});