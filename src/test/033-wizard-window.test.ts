import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isValidSessionWindow } from "@/lib/session-wizard-window";

describe("Spec 033 D05 — session creation time validation", () => {
  const now = new Date("2026-11-07T10:00:00").getTime();
  it("accepts a future session with a later end", () => {
    expect(isValidSessionWindow("2026-11-09T20:00", "2026-11-09T22:00", now)).toBe(true);
  });
  it.each([
    ["", "2026-11-09T22:00"],
    ["2026-11-09T20:00", ""],
    ["2026-11-09T20:00", "2026-11-09T20:00"],
    ["2026-11-09T22:00", "2026-11-09T20:00"],
    ["2026-11-06T20:00", "2026-11-06T22:00"],
    ["bad input", "2026-11-09T22:00"],
  ])("blocks an incomplete, past or reversed window (%s, %s)", (start, end) => {
    expect(isValidSessionWindow(start, end, now)).toBe(false);
  });
});


describe("Spec 033 D05 — local timezone and SSR date-time regression", () => {
  it("delays the date-time minimum until browser hydration, avoiding Cloudflare UTC drift", () => {
    const source = readFileSync("src/routes/sessions.new.tsx", "utf8");
    expect(source).toContain('const [clientLocalMin, setClientLocalMin] = useState("")');
    expect(source).toContain("setClientLocalMin(toLocalInput(new Date()));");
    expect(source).toContain("min={clientLocalMin}");
    expect(source).toContain("min={form.start_at && form.start_at > clientLocalMin ? form.start_at : clientLocalMin}");
    expect(source).not.toContain("min={toLocalInput(new Date())}");
  });
});
