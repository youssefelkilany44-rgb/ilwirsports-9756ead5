import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup, renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicSessionGallery } from "@/components/reviews/PublicSessionGallery";
import { useSessionPublicRefresh } from "@/hooks/use-session-public-refresh";
const mocks = vi.hoisted(() => ({
  on: vi.fn(),
  subscribe: vi.fn(),
  remove: vi.fn(),
  channel: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { channel: mocks.channel, removeChannel: mocks.remove },
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});
function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>
  );
}
describe("R164 media interaction", () => {
  it("renders native video controls and retries expired media through a fresh read", () => {
    const retry = vi.fn();
    render(
      <PublicSessionGallery
        photos={[{ id: "v", url: "https://media/video", is_video: true, caption: "Match video" }]}
        onRetry={retry}
      />,
      { wrapper },
    );
    const video = screen.getByLabelText("Match video");
    expect(video.tagName).toBe("VIDEO");
    expect(video).toHaveAttribute("controls");
    fireEvent.error(video);
    expect(screen.getByRole("alert")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it("loads image without attributing gallery to a reviewer", () => {
    render(
      <PublicSessionGallery
        photos={[{ id: "p", url: "https://media/photo", is_video: false, caption: "Match photo" }]}
      />,
      { wrapper },
    );
    const img = screen.getByAltText("Match photo");
    fireEvent.load(img);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(img.tagName).toBe("IMG");
  });
});
describe("R164 refresh lifecycle", () => {
  it("subscribes to payload-free public broadcast, automatically refreshes, and tears down", () => {
    vi.useFakeTimers();
    const sessionId = "11111111-1111-4111-8111-111111111111";
    const channel = { on: mocks.on, subscribe: mocks.subscribe };
    mocks.channel.mockReturnValue(channel);
    mocks.on.mockReturnValue(channel);
    mocks.subscribe.mockReturnValue(channel);
    const refresh = vi.fn();
    const hook = renderHook(() => useSessionPublicRefresh(sessionId, refresh), { wrapper });
    expect(mocks.channel).toHaveBeenCalledWith("ilwir-public-session:" + sessionId, {
      config: { private: false },
    });
    expect(mocks.on).toHaveBeenCalledTimes(1);
    expect(mocks.on).toHaveBeenCalledWith("broadcast", { event: "refresh" }, expect.any(Function));
    const callback = mocks.on.mock.calls[0][2];
    // Even malicious or full row data is never rendered or used.
    act(() => callback({ new: { review_text: "PRIVATE", guest_email_hash: "SECRET" } }));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => callback({ payload: { version: 1 } }));
    expect(refresh).toHaveBeenCalledTimes(1); // public-channel spam is throttled
    act(() => vi.advanceTimersByTime(2_000));
    act(() => callback({ payload: { version: 1 } }));
    expect(refresh).toHaveBeenCalledTimes(2);
    act(() => window.dispatchEvent(new Event("focus")));
    expect(refresh).toHaveBeenCalledTimes(3);
    act(() => vi.advanceTimersByTime(20_000));
    expect(refresh).toHaveBeenCalledTimes(4);
    hook.unmount();
    expect(mocks.remove).toHaveBeenCalledWith(channel);
    act(() => vi.advanceTimersByTime(120000));
    expect(refresh).toHaveBeenCalledTimes(4);
  });
});
