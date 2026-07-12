import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const { toastMessage, openWhatsAppShare } = vi.hoisted(() => ({
  toastMessage: vi.fn(),
  openWhatsAppShare: vi.fn((_text: string, _opts?: object) => ({
    ok: true,
    method: "window_open" as const,
  })),
}));

vi.mock("sonner", () => ({
  toast: { message: toastMessage, error: vi.fn(), success: vi.fn() },
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));
vi.mock("@/lib/external-open", () => ({ openWhatsAppShare }));

import { toast } from "sonner";

/**
 * Harness mirrors the orchestration used by ShareSheet / PlayerShareSheet for
 * the "Send to brotherhood" button:
 *   1. openWhatsAppShare(...) directly inside the physical click handler
 *   2. start poster generation in the background after the share has launched
 * The harness lets us assert ordering and disabled state without booting the
 * full ShareSheet (which pulls in Supabase, the router, posters, etc).
 */
function ShareHarness({ posterDelay = 20 }: { posterDelay?: number }) {
  const posterGenerated = vi.fn();
  function handleWhatsApp() {
    openWhatsAppShare("text", { context: "send_to_brotherhood" });
    void new Promise((resolve) => setTimeout(resolve, posterDelay)).then(() => posterGenerated());
    toast.message("Opening WhatsApp ⚡");
  }
  return (
    <button
      onClick={handleWhatsApp}
      data-testid="send-btn"
      data-poster-generated={posterGenerated.mock.calls.length}
    >
      Send to brotherhood
    </button>
  );
}

describe("Send to brotherhood UI flow", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("opens WhatsApp synchronously and never disables the button for poster generation", () => {
    render(<ShareHarness posterDelay={30} />);
    const btn = screen.getByTestId("send-btn") as HTMLButtonElement;

    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toContain("Send to brotherhood");

    fireEvent.click(btn);

    expect(openWhatsAppShare).toHaveBeenCalledTimes(1);
    expect(toastMessage).toHaveBeenCalledWith("Opening WhatsApp ⚡");
    expect(btn.disabled).toBe(false);
  });

  it("allows immediate repeated physical clicks because no async state blocks the gesture", () => {
    render(<ShareHarness posterDelay={40} />);
    const btn = screen.getByTestId("send-btn") as HTMLButtonElement;
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(openWhatsAppShare).toHaveBeenCalledTimes(2);
    expect(btn.disabled).toBe(false);
  });
});
