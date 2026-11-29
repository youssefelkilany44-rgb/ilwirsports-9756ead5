import { describe, expect, it } from "vitest";
import type { CanonicalPrayerResult } from "@/lib/prayer-canonical";
import {
  planPrayerReminders,
  reconcilePrayerReminders,
  resolveReminderTransport,
  PRAYER_REMINDER_KEYS,
  type PrayerReminderPlanInput,
  type PrayerReminderPreferences,
} from "@/lib/prayer-reminder-plan";

const now = Date.parse("2026-11-25T16:05:00Z"); // 00:05 MYT, Nov 26
const preferences = (): PrayerReminderPreferences => ({
  enabled: true,
  prayers: {
    fajr: { enabled: true, offsetMinutes: 0 },
    dhuhr: { enabled: true, offsetMinutes: 0 },
    asr: { enabled: true, offsetMinutes: 0 },
    maghrib: { enabled: true, offsetMinutes: 0 },
    isha: { enabled: true, offsetMinutes: 0 },
  },
});
function day(
  date = "2026-11-26",
  timezone = "Asia/Kuala_Lumpur",
  fajr = "05:45",
): CanonicalPrayerResult {
  return {
    date,
    timezone,
    fetchedAt: now - 1000,
    authority: { kind: "official", label: "Test authority", sublabel: "Test zone" },
    timings: { Fajr: fajr, Dhuhr: "13:05", Asr: "16:30", Maghrib: "19:05", Isha: "20:15" },
    prayers: [
      { key: "fajr", label: "Fajr", time: fajr },
      { key: "dhuhr", label: "Dhuhr", time: "13:05" },
      { key: "asr", label: "Asr", time: "16:30" },
      { key: "maghrib", label: "Maghrib", time: "19:05" },
      { key: "isha", label: "Isha", time: "20:15" },
    ],
  };
}
function input(overrides: Partial<PrayerReminderPlanInput> = {}): PrayerReminderPlanInput {
  return {
    nowMs: now,
    actorId: "actor-a",
    installationId: "install-a",
    timezone: "Asia/Kuala_Lumpur",
    preferences: preferences(),
    transport: "native_local",
    days: [day()],
    deliveredKeys: [],
    ...overrides,
  };
}

describe("canonical prayer reminder planning", () => {
  it("uses venue-local date rather than UTC and schedules precisely five prayers", () => {
    const result = planPrayerReminders(input());
    expect(result.status).toBe("ready");
    expect(result.items.map((item) => item.prayer)).toEqual(PRAYER_REMINDER_KEYS);
    expect(result.items[0].fireAtMs).toBe(Date.parse("2026-11-25T21:45:00Z"));
    expect(result.items.every((item) => item.prayerDate === "2026-11-26")).toBe(true);
    expect(new Set(result.items.map((item) => item.key)).size).toBe(5);
  });

  it("retains canonical seconds and marks an unavailable current day as partial", () => {
    const result = planPrayerReminders(
      input({ days: [day("2026-11-26", "Asia/Kuala_Lumpur", "05:45:30")] }),
    );
    expect(result.items[0].fireAtMs).toBe(Date.parse("2026-11-25T21:45:30Z"));
    const future = planPrayerReminders(input({ days: [day("2026-11-27")] }));
    expect(future.status).toBe("partial");
    expect(future.items).toHaveLength(5);
  });

  it("rejects an ambiguous Isha date rollover rather than assigning it to the wrong day", () => {
    const value = day();
    value.timings.Isha = "00:15";
    value.prayers[4].time = "00:15";
    expect(planPrayerReminders(input({ days: [value] }))).toMatchObject({
      status: "partial",
      items: [],
    });
  });
  it("honors per-prayer toggles and signed minute offsets", () => {
    const prefs = preferences();
    prefs.prayers.fajr.offsetMinutes = -20;
    prefs.prayers.dhuhr.enabled = false;
    prefs.prayers.isha.offsetMinutes = 15;
    const result = planPrayerReminders(input({ preferences: prefs }));
    expect(result.items.map((item) => item.prayer)).toEqual(["fajr", "asr", "maghrib", "isha"]);
    expect(result.items[0].fireAtMs).toBe(Date.parse("2026-11-25T21:25:00Z"));
    expect(result.items[3].fireAtMs).toBe(Date.parse("2026-11-26T12:30:00Z"));
  });

  it("does not resurrect elapsed reminders, including during local midnight", () => {
    const result = planPrayerReminders(input({ nowMs: Date.parse("2026-11-26T06:00:00Z") }));
    expect(result.items.map((item) => item.prayer)).toEqual(["asr", "maghrib", "isha"]);
  });

  it("retains the prayer day when an offset crosses midnight", () => {
    const prefs = preferences();
    prefs.prayers.fajr.offsetMinutes = -30;
    const result = planPrayerReminders(
      input({
        nowMs: Date.parse("2026-11-25T15:00:00Z"),
        days: [
          {
            ...day("2026-11-26", "Asia/Kuala_Lumpur", "00:15"),
            fetchedAt: Date.parse("2026-11-25T14:59:00Z"),
          },
        ],
        preferences: prefs,
      }),
    );
    expect(result.items[0].prayerDate).toBe("2026-11-26");
    expect(result.items[0].fireAtMs).toBe(Date.parse("2026-11-25T15:45:00Z"));
  });

  it("does not use browser timezone or UTC fallback for missing or mismatched authority zone", () => {
    expect(planPrayerReminders(input({ timezone: "Not/AZone" })).status).toBe("invalid");
    expect(planPrayerReminders(input({ days: [day("2026-11-26", "UTC")] })).items).toEqual([]);
    expect(planPrayerReminders(input({ days: [{ ...day(), timezone: null }] })).items).toEqual([]);
  });

  it("rejects stale, future-fetched, malformed, duplicate-day and inconsistent canonical results", () => {
    for (const days of [
      [{ ...day(), fetchedAt: now - 86400001 }],
      [{ ...day(), fetchedAt: now + 60001 }],
      [day("2026-02-30")],
      [day(), day()],
      [{ ...day(), timings: { ...day().timings, Fajr: "99:99" } }],
      [{ ...day(), prayers: day().prayers.slice(1) }],
      [{ ...day(), prayers: [...day().prayers.slice(0, 4), day().prayers[0]] }],
    ]) {
      expect(planPrayerReminders(input({ days })).items).toEqual([]);
    }
  });

  it("does not invent a sixth prayer when an unexpected row is returned", () => {
    const invalid = day();
    invalid.prayers.push({ key: "sunrise", label: "Sunrise", time: "07:00" } as never);
    expect(planPrayerReminders(input({ days: [invalid] })).items).toEqual([]);
  });

  it("rejects unsupported offsets, signed-out state, and disabled preferences", () => {
    const prefs = preferences();
    prefs.prayers.fajr.offsetMinutes = 121;
    expect(planPrayerReminders(input({ preferences: prefs })).status).toBe("invalid");
    expect(planPrayerReminders(input({ actorId: null })).status).toBe("disabled");
    expect(
      planPrayerReminders(input({ preferences: { ...preferences(), enabled: false } })).items,
    ).toEqual([]);
    expect(planPrayerReminders(input({ transport: "unavailable" })).status).toBe("unavailable");
  });

  it("marks estimated authority without presenting it as official", () => {
    const result = planPrayerReminders(input({ days: [{ ...day(), estimated: true }] }));
    expect(result.items.every((item) => item.estimated)).toBe(true);
  });

  it("supports fractional-hour zones and rejects DST gaps and folds rather than guessing", () => {
    const kathmandu = planPrayerReminders(
      input({
        timezone: "Asia/Kathmandu",
        days: [day("2026-11-26", "Asia/Kathmandu", "05:45")],
      }),
    );
    expect(kathmandu.items[0].fireAtMs).toBe(Date.parse("2026-11-26T00:00:00Z"));
    for (const [date, time] of [
      ["2026-03-08", "02:30"],
      ["2026-11-01", "01:30"],
    ]) {
      const instant = Date.parse(date + "T00:00:00Z");
      const result = planPrayerReminders(
        input({
          nowMs: instant,
          timezone: "America/New_York",
          days: [{ ...day(date, "America/New_York", time), fetchedAt: instant }],
        }),
      );
      expect(result.items).toEqual([]);
      expect(result.status).toBe("partial");
    }
  });

  it("keeps logical identity stable through offset, zone, and transport changes", () => {
    const original = planPrayerReminders(input()).items;
    const prefs = preferences();
    prefs.prayers.fajr.offsetMinutes = 10;
    const changed = planPrayerReminders(
      input({
        preferences: prefs,
        timezone: "Asia/Singapore",
        days: [day("2026-11-26", "Asia/Singapore", "06:00")],
        transport: "hosted_push",
      }),
    ).items;
    expect(changed[0].key).toBe(original[0].key);
    expect(changed[0].fireAtMs).not.toBe(original[0].fireAtMs);
    expect(
      planPrayerReminders(input({ deliveredKeys: [original[0].key] })).items.map(
        (item) => item.prayer,
      ),
    ).toEqual(["dhuhr", "asr", "maghrib", "isha"]);
    expect(planPrayerReminders(input({ actorId: "actor-b" })).items[0].key).not.toBe(
      original[0].key,
    );
  });
});

describe("transport and reconciliation", () => {
  const granted = {
    platform: "web" as const,
    permission: "granted" as const,
    nativeScheduling: false,
    hostedConfirmed: true,
    foregroundSupported: true,
  };
  it("chooses exactly one supported transport and never advertises foreground as hosted", () => {
    expect(resolveReminderTransport(granted)).toBe("hosted_push");
    expect(resolveReminderTransport({ ...granted, hostedConfirmed: false })).toBe(
      "foreground_only",
    );
    expect(resolveReminderTransport({ ...granted, permission: "denied" })).toBe("unavailable");
    expect(
      resolveReminderTransport({ ...granted, platform: "native", nativeScheduling: true }),
    ).toBe("native_local");
    expect(resolveReminderTransport({ ...granted, platform: "native" })).toBe("unavailable");
  });

  it("does not reschedule unchanged receipts; replaces changed schedules and cancels logout", () => {
    const pending = planPrayerReminders(input()).items;
    const prefs = preferences();
    prefs.prayers.fajr.offsetMinutes = 15;
    const desired = planPrayerReminders(input({ preferences: prefs })).items;
    expect(reconcilePrayerReminders("install-a", pending, pending)).toEqual({
      cancel: [],
      schedule: [],
    });
    expect(reconcilePrayerReminders("install-a", pending, desired)).toEqual({
      cancel: [pending[0]],
      schedule: [desired[0]],
    });
    expect(reconcilePrayerReminders("install-a", pending, [])).toEqual({
      cancel: pending,
      schedule: [],
    });
  });

  it("cancels prior account on same installation without touching another installation", () => {
    const pending = planPrayerReminders(input()).items;
    const other = planPrayerReminders(input({ installationId: "install-b" })).items;
    const desired = planPrayerReminders(input({ actorId: "actor-b" })).items;
    expect(reconcilePrayerReminders("install-a", [...pending, ...other], desired)).toEqual({
      cancel: pending,
      schedule: desired,
    });
  });

  it("repairs duplicate pending receipts instead of retaining two alarms", () => {
    const pending = planPrayerReminders(input()).items;
    const duplicate = { ...pending[0], transport: "hosted_push" as const };
    expect(reconcilePrayerReminders("install-a", [...pending, duplicate], pending)).toEqual({
      cancel: [pending[0], duplicate],
      schedule: [pending[0]],
    });
  });
  it("cancels previous transport before scheduling replacements", () => {
    const pending = planPrayerReminders(input()).items;
    const desired = planPrayerReminders(input({ transport: "hosted_push" })).items;
    expect(reconcilePrayerReminders("install-a", pending, desired)).toEqual({
      cancel: pending,
      schedule: desired,
    });
  });
});
