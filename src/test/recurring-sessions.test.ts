import { describe, expect, it } from "vitest";
import { buildSessionChips } from "@/components/sessions/SessionChips";

const recurrenceChip = (recurrence_rule?: string | null) =>
  buildSessionChips({ recurrence_rule }).find((chip) => chip.key === "x:recurrence");

describe("recurring session chips", () => {
  it.each([
    ["FREQ=DAILY", "sessions.chip.daily"],
    ["FREQ=WEEKLY", "sessions.chip.weekly"],
    ["FREQ=WEEKLY;INTERVAL=2", "sessions.chip.biweekly"],
    ["FREQ=MONTHLY", "sessions.chip.monthly"],
  ])("labels %s accurately", (recurrence_rule, labelKey) => {
    expect(recurrenceChip(recurrence_rule)).toMatchObject({
      key: "x:recurrence",
      labelKey,
      group: "extras",
    });
  });

  it("uses a generic repeat label for an unrecognized non-empty rule", () => {
    expect(recurrenceChip("FREQ=YEARLY;BYMONTH=4")).toMatchObject({
      key: "x:recurrence",
      labelKey: "sessions.chip.repeats",
      group: "extras",
    });
  });

  it.each([undefined, null, ""])("omits the recurrence chip when the rule is %s", (recurrence_rule) => {
    expect(recurrenceChip(recurrence_rule)).toBeUndefined();
  });
});
