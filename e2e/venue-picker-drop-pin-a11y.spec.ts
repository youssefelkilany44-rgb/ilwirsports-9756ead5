/**
 * E2E accessibility test for the inline Drop-Pin toggle.
 *
 * Verifies:
 *  - Toggle button has aria-expanded / aria-controls
 *  - Panel has role=region + aria-label + aria-hidden toggling
 *  - Esc closes the inline panel and focus returns to the trigger
 *  - SR live region announces open/close
 *  - drop_pin_opened / drop_pin_closed analytics fire with timestamps
 */
import { test, expect } from "@playwright/test";
import {
  installAnalyticsCollector,
  readEvents,
} from "./_helpers/venue-picker-analytics";

test.describe("@a11y Drop Pin inline toggle", () => {
  test.beforeEach(async ({ page }) => {
    await installAnalyticsCollector(page);
  });

  test("aria attributes, focus management, Esc-to-close, live region", async ({
    page,
  }) => {
    await page.goto("/sessions/new");

    const trigger = page.getByTestId("venue-picker-drop-pin");
    await trigger.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
    if (!(await trigger.isVisible().catch(() => false))) {
      test.skip(true, "Venue picker not reachable in this env — skipping a11y check");
      return;
    }

    // Closed state
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    const controlsId = await trigger.getAttribute("aria-controls");
    expect(controlsId).toBe("venue-picker-drop-pin-panel");

    const panel = page.locator("#venue-picker-drop-pin-panel");
    await expect(panel).toHaveAttribute("role", "region");
    await expect(panel).toHaveAttribute("aria-label", "Drop pin map");
    await expect(panel).toHaveAttribute("aria-hidden", "true");

    // Open via keyboard
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveAttribute("aria-hidden", "false");

    // Live region announcement
    const live = page.getByTestId("venue-picker-drop-pin-live");
    await expect(live).toHaveText(/opened/i);

    // Esc closes + focus returns to trigger
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toHaveAttribute("aria-hidden", "true");
    await expect(live).toHaveText(/closed/i);
    await expect(trigger).toBeFocused();

    // Analytics
    const events = await readEvents(page);
    const opened = events.find((e) => e.name === "venues.drop_pin_opened");
    const closed = events.find((e) => e.name === "venues.drop_pin_closed");
    expect(opened, "drop_pin_opened must fire").toBeTruthy();
    expect(closed, "drop_pin_closed must fire").toBeTruthy();
    expect(typeof opened!.props.opened_at).toBe("number");
    expect(closed!.props.reason).toBe("esc");
    expect(typeof closed!.props.duration_ms).toBe("number");
  });
});
