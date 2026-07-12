import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DmChatErrorFallback } from "@/routes/dm.$userId";

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    createFileRoute: () => () => ({ useParams: () => ({ userId: "peer" }) }),
    redirect: vi.fn(),
    Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: vi.fn(), getUser: vi.fn(), onAuthStateChange: vi.fn() },
    channel: vi.fn(),
    removeChannel: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    storage: { from: vi.fn() },
  },
}));

describe("Chats tab dm-media failure UI", () => {
  it("renders a safe retry option when media/RLS failures trip the chat fallback", () => {
    const reset = vi.fn();
    render(
      <DmChatErrorFallback
        error={new Error("Backend rejected the request (auth or row-level security)")}
        reset={reset}
      />,
    );

    expect(screen.getByText(/chat didn’t load safely/i)).toBeTruthy();
    expect(screen.getByText(/auth or row-level security/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
