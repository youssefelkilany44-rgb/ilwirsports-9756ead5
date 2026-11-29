import { useEffect, useMemo, useState } from "react";
import {
  type PrayerReminderCoordinator,
  type PrayerReminderRequest,
  type PrayerReminderSyncResult,
} from "@/lib/prayer-reminder-coordinator";

/**
 * Mount at the authenticated shell with a stable installation coordinator.
 * Feed only canonical responses for the current location, current saved
 * preferences, actual transport capability, and null actor on logout.
 *
 * Unmounting a route does not cancel native/hosted reminders. Account signout
 * must be reconciled explicitly; the transport authority must also revoke
 * its old actor binding when the authentication session changes.
 */
export function usePrayerReminders(
  coordinator: PrayerReminderCoordinator,
  request: PrayerReminderRequest,
): PrayerReminderSyncResult | null {
  // These are bounded, JSON-compatible, locally constructed inputs. A stable
  // value avoids restarting reconciliation on every unrelated shell render.
  const signature = JSON.stringify(request);
  const stableRequest = useMemo(() => JSON.parse(signature) as PrayerReminderRequest, [signature]);
  const [observation, setObservation] = useState<{
    signature: string;
    coordinator: PrayerReminderCoordinator;
    result: PrayerReminderSyncResult;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void coordinator.reconcile(stableRequest).then((result) => {
      if (active) setObservation({ signature, coordinator, result });
    });
    return () => {
      active = false;
    };
  }, [coordinator, signature, stableRequest]);

  if (
    !observation ||
    observation.signature !== signature ||
    observation.coordinator !== coordinator
  )
    return null;
  return observation.result;
}
