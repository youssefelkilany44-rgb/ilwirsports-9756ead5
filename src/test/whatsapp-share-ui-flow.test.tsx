import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { useState } from "react";

const { toastMessage, openWhatsAppShare } = vi.hoisted(() => ({
  toastMessage: vi.fn(),
  openWhatsAppShare: vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 10));
    return { ok: true, method: "window_open" as const };
  }),
}));

vi.mock("sonner", () => ({
  toast: { message: toastMessage, error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/external-open", () => ({ openWhatsAppShare }));

import { toast } from "sonner";

/**
 * Harness mirrors the orchestration used by ShareSheet / PlayerShareSheet for
 * the "Send to brotherhood" button:
 *   1. toast "Preparing your ILWIR premium share ⚡"
 *   2. render poster (simulated async)
 *   3. toast "Opening WhatsApp…"
 *   4. await openWhatsAppShare(...)
 *   5. re-enable the button
 * The harness lets us assert ordering and disabled state without booting the
 * full ShareSheet (which pulls in Supabase, the router, posters, etc).
 */
function ShareHarness({ posterDelay = 20 }: { posterDelay?: number }) {
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);
  async function handleWhatsApp() {
    setSharingWhatsApp(true);
    toast.message("Preparing your ILWIR premium share ⚡");
    try {
      await new Promise((r) => setTimeout(r, posterDelay)); // poster render
      toast.message("Opening WhatsApp…");
      const { openWhatsAppShare: open } = await import("@/lib/external-open");
      await open("text", { context: "send_to_brotherhood" });
    } finally {
      setSharingWhatsApp(false);
    }
  }
  return (
    <button onClick={handleWhatsApp} disabled={sharingWhatsApp} data-testid="send-btn">
      {sharingWhatsApp ? "Opening WhatsApp…" : "Send to brotherhood"}
    </button>
  );
}

describe("Send to brotherhood UI flow", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows Preparing → Opening toasts in order and disables the button while the poster is generated", async () => {
    render(<ShareHarness posterDelay={30} />);
    const btn = screen.getByTestId("send-btn") as HTMLButtonElement;

    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toContain("Send to brotherhood");

    fireEvent.click(btn);

    // First toast fires synchronously, button disables, label flips.
    await waitFor(() => expect(btn.disabled).toBe(true));
    expect(btn.textContent).toContain("Opening WhatsApp…");
    expect(toastMessage).toHaveBeenNthCalledWith(1, "Preparing your ILWIR premium share ⚡");

    // "Opening WhatsApp…" toast only fires AFTER the poster step completes
    // (i.e. it shouldn't appear before "Preparing").
    await waitFor(() => expect(toastMessage).toHaveBeenCalledTimes(2));
    const order = toastMessage.mock.calls.map((c) => c[0]);
    expect(order).toEqual([
      "Preparing your ILWIR premium share ⚡",
      "Opening WhatsApp…",
    ]);

    // openWhatsAppShare is invoked after both toasts.
    expect(openWhatsAppShare).toHaveBeenCalledTimes(1);

    // Button re-enables after the share resolves.
    await waitFor(() => expect(btn.disabled).toBe(false));
  });

  it("does not allow a second share to start while one is in flight", async () => {
    render(<ShareHarness posterDelay={40} />);
    const btn = screen.getByTestId("send-btn") as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(btn.disabled).toBe(true));
    fireEvent.click(btn); // should be a no-op while disabled
    await waitFor(() => expect(btn.disabled).toBe(false));
    expect(openWhatsAppShare).toHaveBeenCalledTimes(1);
  });
});
