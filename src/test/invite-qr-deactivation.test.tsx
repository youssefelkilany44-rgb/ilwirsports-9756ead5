/**
 * Verifies that the invite QR tile applies the visual "inactive" treatment
 * (greyscale + blur + overlay) the moment its state prop flips from active
 * to revoked or expired, and that it tags itself with data attributes a
 * manual QA tester can rely on.
 *
 * Manual QA checklist (mirror in test plan):
 *   1. As a host, share a fresh link invite — confirm the QR is crisp,
 *      coloured, and shows the "Scan to join" tooltip on hover.
 *   2. Tap "Revoke" — the same QR should immediately blur, desaturate, and
 *      show the rose "REVOKED" lock overlay with no page reload.
 *   3. Let an invite hit its expires_at — within ~30s the QR should flip to
 *      "EXPIRED" without manual refresh (real-time tick).
 *   4. Hover the disabled QR — tooltip must explain that the server enforces
 *      validity at redeem time.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("qrcode", () => ({
  default: { toCanvas: vi.fn(async () => undefined) },
  toCanvas: vi.fn(async () => undefined),
}));

import { InviteQrTile } from "@/components/sessions/InviteQrTile";

function getCanvas() {
  return screen.getByTestId("invite-qr-canvas") as HTMLCanvasElement;
}

describe("InviteQrTile deactivation", () => {
  it("renders an active QR without the inactive overlay", () => {
    render(
      <InviteQrTile
        url="https://ilwir.app/sessions/x?invite=tok"
        state="active"
        size={120}
        label="Scan to join"
      />,
    );
    const canvas = getCanvas();
    expect(canvas.className).not.toMatch(/blur/);
    expect(canvas.className).not.toMatch(/grayscale/);
    expect(canvas.getAttribute("aria-disabled")).toBe("false");
    expect(screen.queryByTestId("invite-qr-inactive-overlay")).toBeNull();
    cleanup();
  });

  it("greys out, blurs, and overlays the QR when revoked", () => {
    render(
      <InviteQrTile
        url="https://ilwir.app/sessions/x?invite=tok"
        state="revoked"
        size={120}
      />,
    );
    const canvas = getCanvas();
    expect(canvas.className).toMatch(/grayscale/);
    expect(canvas.className).toMatch(/blur/);
    expect(canvas.className).toMatch(/opacity-40/);
    expect(canvas.getAttribute("aria-disabled")).toBe("true");

    const overlay = screen.getByTestId("invite-qr-inactive-overlay");
    expect(overlay).toBeTruthy();
    expect(overlay.textContent ?? "").toMatch(/Revoked/i);

    const frame = screen.getByTestId("invite-qr-frame");
    expect(frame.getAttribute("data-inactive")).toBe("true");
    expect(frame.getAttribute("data-state")).toBe("revoked");
    cleanup();
  });

  it("applies the same disabled treatment when expired and labels the overlay accordingly", () => {
    render(
      <InviteQrTile
        url="https://ilwir.app/sessions/x?invite=tok"
        state="expired"
        size={120}
      />,
    );
    const canvas = getCanvas();
    expect(canvas.className).toMatch(/grayscale/);
    expect(canvas.className).toMatch(/blur/);

    const overlay = screen.getByTestId("invite-qr-inactive-overlay");
    expect(overlay.textContent ?? "").toMatch(/Expired/i);

    const frame = screen.getByTestId("invite-qr-frame");
    expect(frame.getAttribute("data-state")).toBe("expired");
    cleanup();
  });

  it("communicates server-side enforcement through the tooltip and helper copy", () => {
    const { container } = render(
      <InviteQrTile
        url="https://ilwir.app/sessions/x?invite=tok"
        state="revoked"
        size={120}
      />,
    );
    // The wrapper carries the explanatory tooltip via the native `title` attr.
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute("title") ?? "").toMatch(/server/i);
    expect(container.textContent ?? "").toMatch(/server enforces validity/i);
    cleanup();
  });
});
