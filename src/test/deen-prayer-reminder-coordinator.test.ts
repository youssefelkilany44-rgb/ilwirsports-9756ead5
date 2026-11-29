import { describe, expect, it, vi } from "vitest";
import {
  PrayerReminderCoordinator,
  type PrayerReminderRequest,
  type PrayerReminderStore,
} from "@/lib/prayer-reminder-coordinator";
import { planPrayerReminders, type PrayerReminderItem } from "@/lib/prayer-reminder-plan";

const now = Date.parse("2026-11-26T00:00:00Z");
const timezone = "Asia/Kuala_Lumpur";
const request = (overrides: Partial<PrayerReminderRequest> = {}): PrayerReminderRequest => ({
  actorId: "actor-a",
  installationId: "install-a",
  timezone,
  transport: "native_local",
  preferences: {
    enabled: true,
    prayers: {
      fajr: { enabled: true, offsetMinutes: 0 },
      dhuhr: { enabled: true, offsetMinutes: 0 },
      asr: { enabled: true, offsetMinutes: 0 },
      maghrib: { enabled: true, offsetMinutes: 0 },
      isha: { enabled: true, offsetMinutes: 0 },
    },
  },
  days: [
    {
      date: "2026-11-26",
      timezone,
      fetchedAt: now,
      authority: { kind: "official", label: "Test authority", sublabel: "Test zone" },
      timings: { Fajr: "05:45", Dhuhr: "13:05", Asr: "16:30", Maghrib: "19:05", Isha: "20:15" },
      prayers: [
        { key: "fajr", label: "Fajr", time: "05:45" },
        { key: "dhuhr", label: "Dhuhr", time: "13:05" },
        { key: "asr", label: "Asr", time: "16:30" },
        { key: "maghrib", label: "Maghrib", time: "19:05" },
        { key: "isha", label: "Isha", time: "20:15" },
      ],
    },
  ],
  ...overrides,
});

function fixture(initial: PrayerReminderItem[] = []) {
  let pending = [...initial];
  let deliveredKeys: string[] = [];
  const events: string[] = [];
  const store = {
    read: vi.fn(async () => ({
      complete: true,
      pending: [...pending],
      deliveredKeys: [...deliveredKeys],
    })),
    cancel: vi.fn(async (item: PrayerReminderItem): Promise<"confirmed" | "uncertain"> => {
      events.push("cancel:" + item.transport + ":" + item.prayer);
      pending = pending.filter(
        (entry) => entry.key !== item.key || entry.transport !== item.transport,
      );
      return "confirmed";
    }),
    schedule: vi.fn(
      async (
        item: PrayerReminderItem,
      ): Promise<"scheduled" | "uncertain" | "already_delivered"> => {
        events.push("schedule:" + item.transport + ":" + item.prayer);
        pending.push(item);
        return "scheduled";
      },
    ),
  } satisfies PrayerReminderStore;
  return {
    store,
    events,
    pending: () => pending,
    delivered: (keys: string[]) => {
      deliveredKeys = keys;
    },
  };
}
const planned = (value = request()) =>
  planPrayerReminders({
    ...value,
    nowMs: now,
    deliveredKeys: [],
  }).items;

describe("prayer reminder transport reconciliation coordinator", () => {
  it("schedules only upcoming prayers and does not reschedule on an identical request", async () => {
    const { store, pending } = fixture();
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect(await controller.reconcile(request())).toEqual({
      state: "ready",
      scheduled: 4,
      cancelled: 0,
    });
    expect(pending().map((item) => item.prayer)).toEqual(["dhuhr", "asr", "maghrib", "isha"]);
    expect(await controller.reconcile(request())).toEqual({
      state: "ready",
      scheduled: 0,
      cancelled: 0,
    });
  });

  it("requires confirmed cancellation of all native alarms before enabling push", async () => {
    const { store, events } = fixture(planned());
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect(await controller.reconcile(request({ transport: "hosted_push" }))).toEqual({
      state: "ready",
      cancelled: 4,
      scheduled: 4,
    });
    expect(events.slice(0, 4).every((event) => event.startsWith("cancel:native_local"))).toBe(true);
    expect(events.slice(4).every((event) => event.startsWith("schedule:hosted_push"))).toBe(true);
  });

  it("does not schedule a fallback or replacement after an uncertain cancellation", async () => {
    const { store } = fixture(planned());
    store.cancel.mockResolvedValueOnce("uncertain");
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect(await controller.reconcile(request({ transport: "hosted_push" }))).toEqual({
      state: "unconfirmed",
      cancelled: 0,
      scheduled: 0,
    });
    expect(store.schedule).not.toHaveBeenCalled();
  });

  it("does not mutate an incomplete or failed receipt snapshot", async () => {
    const { store } = fixture();
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    store.read.mockResolvedValueOnce({ complete: false, pending: [], deliveredKeys: [] });
    expect((await controller.reconcile(request())).state).toBe("unconfirmed");
    store.read.mockRejectedValueOnce(new Error("unavailable"));
    expect((await controller.reconcile(request())).state).toBe("unconfirmed");
    expect(store.cancel).not.toHaveBeenCalled();
    expect(store.schedule).not.toHaveBeenCalled();
  });

  it("cancels previous account on logout and preserves other installations", async () => {
    const other = planned(request({ actorId: "actor-b", installationId: "install-b" }));
    const { store, pending } = fixture([...planned(), ...other]);
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect(await controller.reconcile(request({ actorId: null }))).toEqual({
      state: "disabled",
      cancelled: 4,
      scheduled: 0,
    });
    expect(pending()).toEqual(other);
  });

  it("re-reads the private delivered ledger and never schedules a delivered occurrence", async () => {
    const { store, pending, delivered } = fixture();
    delivered([planned()[0].key]);
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect((await controller.reconcile(request())).scheduled).toBe(3);
    expect(pending().map((item) => item.prayer)).not.toContain("dhuhr");
  });

  it("serializes logout behind an in-flight schedule and cancels the confirmed prior occurrence", async () => {
    const { store, pending } = fixture();
    const original = store.schedule.getMockImplementation();
    if (!original) throw new Error("Missing fixture implementation");
    let release: () => void = () => {};
    let entered: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    store.schedule.mockImplementationOnce(async (item) => {
      entered();
      await gate;
      return original(item);
    });
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    const before = controller.reconcile(request());
    await started;
    const logout = controller.reconcile(request({ actorId: null }));
    release();
    expect(await before).toEqual({ state: "superseded", cancelled: 0, scheduled: 1 });
    expect(await logout).toEqual({ state: "disabled", cancelled: 1, scheduled: 0 });
    expect(pending()).toEqual([]);
    expect(store.schedule).toHaveBeenCalledTimes(1);
  });

  it("stops on uncertain scheduling and reconciles on the next request", async () => {
    const { store } = fixture();
    store.schedule.mockResolvedValueOnce("uncertain");
    const controller = new PrayerReminderCoordinator("install-a", store, () => now);
    expect((await controller.reconcile(request())).state).toBe("unconfirmed");
    expect(store.schedule).toHaveBeenCalledTimes(1);
    expect((await controller.reconcile(request())).scheduled).toBe(4);
  });
});
