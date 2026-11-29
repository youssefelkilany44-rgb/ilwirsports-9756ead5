import {
  planPrayerReminders,
  reconcilePrayerReminders,
  type PrayerReminderItem,
  type PrayerReminderPlan,
  type PrayerReminderPlanInput,
} from "@/lib/prayer-reminder-plan";

export type PrayerReminderRequest = Omit<PrayerReminderPlanInput, "nowMs" | "deliveredKeys">;

// Transport implementation must maintain a durable, private installation ledger.
// A snapshot is complete only if every applicable transport was reconciled.
// Do not derive "delivered" from an FCM provider acceptance receipt.
export interface PrayerReminderStore {
  read(installationId: string): Promise<{
    complete: boolean;
    pending: readonly PrayerReminderItem[];
    deliveredKeys: readonly string[];
  }>;
  // Confirm actual cancellation (or verified absence), not merely dispatch of a request.
  cancel(item: PrayerReminderItem): Promise<"confirmed" | "uncertain">;
  // Atomic idempotency/actor checks at transport authority are still required.
  schedule(item: PrayerReminderItem): Promise<"scheduled" | "already_delivered" | "uncertain">;
}

export type PrayerReminderSyncResult = {
  state: PrayerReminderPlan["status"] | "superseded" | "unconfirmed";
  cancelled: number;
  scheduled: number;
};

/**
 * Serializes changes within an installation. The store owns cross-tab/process
 * idempotency and server actor authority. Keep one coordinator per installation
 * at the authenticated shell, rather than mounting one per route.
 */
export class PrayerReminderCoordinator {
  private revision = 0;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly installationId: string,
    private readonly store: PrayerReminderStore,
    private readonly clock: () => number = Date.now,
  ) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(installationId)) {
      throw new Error("Invalid reminder installation");
    }
  }

  reconcile(request: PrayerReminderRequest): Promise<PrayerReminderSyncResult> {
    const revision = ++this.revision;
    const run = () => this.sync(request, revision);
    const result = this.tail.then(run, run);
    // One failed transport request must not poison the next logout/reconciliation.
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async sync(
    request: PrayerReminderRequest,
    revision: number,
  ): Promise<PrayerReminderSyncResult> {
    let cancelled = 0;
    let scheduled = 0;
    const result = (state: PrayerReminderSyncResult["state"]): PrayerReminderSyncResult => ({
      state,
      cancelled,
      scheduled,
    });
    const stale = () => revision !== this.revision;
    if (stale()) return result("superseded");
    if (request.installationId !== this.installationId) return result("invalid");

    try {
      const snapshot = await this.store.read(this.installationId);
      if (stale()) return result("superseded");
      if (
        snapshot.complete !== true ||
        !Array.isArray(snapshot.pending) ||
        !Array.isArray(snapshot.deliveredKeys)
      )
        return result("unconfirmed");
      const plan = planPrayerReminders({
        ...request,
        nowMs: this.clock(),
        deliveredKeys: snapshot.deliveredKeys,
      });
      const changes = reconcilePrayerReminders(this.installationId, snapshot.pending, plan.items);
      // In particular, never enable push while prior native cancellation is uncertain.
      for (const item of changes.cancel) {
        if (stale()) return result("superseded");
        if ((await this.store.cancel(item)) !== "confirmed") return result("unconfirmed");
        cancelled++;
      }
      let elapsedDuringSync = false;
      for (const item of changes.schedule) {
        if (stale()) return result("superseded");
        if (item.fireAtMs <= this.clock()) {
          elapsedDuringSync = true;
          continue;
        }
        const outcome = await this.store.schedule(item);
        if (outcome === "scheduled") scheduled++;
        else if (outcome !== "already_delivered") return result("unconfirmed");
      }
      return result(stale() ? "superseded" : elapsedDuringSync ? "partial" : plan.status);
    } catch {
      // Leave uncertain receipts for the next complete read. Never claim success,
      // clear a foreign receipt, or fall back to another transport here.
      return result("unconfirmed");
    }
  }
}
