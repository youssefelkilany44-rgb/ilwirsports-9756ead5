/**
 * Shared schema validators for Venue Picker analytics payloads.
 *
 * Centralizing these keeps the Drop-Pin, Confirm, and GPS-header specs
 * in lock-step: if a dashboard funnel field name or type changes, every
 * spec fails together instead of drifting silently.
 */
import { expect, type Page } from "@playwright/test";

export type AnalyticsEvent = { name: string; props: Record<string, any> };

export async function installAnalyticsCollector(page: Page) {
  await page.addInitScript(() => {
    (window as any).__events = [] as AnalyticsEvent[];
    window.addEventListener("ilwir:analytics", (e: Event) => {
      const detail = (e as CustomEvent).detail;
      (window as any).__events.push({
        name: detail?.name,
        props: detail?.props ?? {},
      });
    });
  });
}

export async function readEvents(page: Page): Promise<AnalyticsEvent[]> {
  return page.evaluate(() => (window as any).__events as AnalyticsEvent[]);
}

export async function clearEvents(page: Page) {
  await page.evaluate(() => {
    (window as any).__events = [];
  });
}

/** Allowed enum values — keep in sync with VenuePickerSheet.tsx. */
export const GPS_STATES = ["ready", "missing"] as const;

export function assertGpsHeaderPayload(ev: AnalyticsEvent) {
  expect(ev.name).toBe("venue_picker_gps_header_shown");
  const p = ev.props;
  // Field names
  expect(Object.keys(p).sort()).toEqual(
    expect.arrayContaining(["gps_state", "has_city", "has_country"]),
  );
  // Types
  expect(typeof p.gps_state).toBe("string");
  expect(typeof p.has_city).toBe("boolean");
  expect(typeof p.has_country).toBe("boolean");
  // Enums
  expect(GPS_STATES).toContain(p.gps_state);
}

export function assertDropPinOpenedPayload(ev: AnalyticsEvent) {
  expect(ev.name).toBe("venues.drop_pin_opened");
  const p = ev.props;
  expect(p).toEqual(
    expect.objectContaining({
      sport_id: expect.anything(),
      has_prefill: expect.any(Boolean),
    }),
  );
  expect(typeof p.has_prefill).toBe("boolean");
}

export function assertPinConfirmedPayload(ev: AnalyticsEvent) {
  expect(ev.name).toBe("venues.pin_route_confirmed");
  const p = ev.props;
  expect(p).toEqual(
    expect.objectContaining({
      sport_id: expect.anything(),
      has_address: expect.any(Boolean),
    }),
  );
  expect(typeof p.has_address).toBe("boolean");
  // distance_km is nullable number — accept null or finite
  if (p.distance_km !== null && p.distance_km !== undefined) {
    expect(typeof p.distance_km).toBe("number");
    expect(Number.isFinite(p.distance_km)).toBe(true);
  }
}
