import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  user: null as null | { id: string },
  from: vi.fn(),
  channel: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: state.from, channel: state.channel },
}));

import { ArenaLiveStrip } from "@/components/sessions/ArenaLiveStrip";

beforeEach(() => {
  state.user = null;
  state.from.mockReset();
  state.channel.mockReset();
});
afterEach(cleanup);

describe("028 live arena public truth", () => {
  it("does not display an unverified running status or fabricated 0-0 when signed out", () => {
    const unverifiedProps = {
      sessionId: "session-1",
      publicSnapshot: {
        status: "running" as const,
        left_label: "Home",
        right_label: "Away",
        left_score: 0,
        right_score: 0,
      },
    };
    const { container } = render(<ArenaLiveStrip {...unverifiedProps} />);
    expect(container).toBeEmptyDOMElement();
    expect(state.from).not.toHaveBeenCalled();
    expect(state.channel).not.toHaveBeenCalled();
  });

  it("continues to show the actual authenticated match score", async () => {
    state.user = { id: "viewer" };
    const result = {
      status: "paused",
      duration_seconds: 3600,
      started_at_ms: null,
      accumulated_paused_ms: 0,
      left_label: "Green",
      right_label: "Gold",
      left_color: "#10b981",
      right_color: "#f5c542",
      left_score: 2,
      right_score: 1,
    };
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: result, error: null }),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    state.from.mockReturnValue(query);
    state.channel.mockReturnValue({ on: vi.fn().mockReturnValue({}) });
    render(<ArenaLiveStrip sessionId="session-1" />);
    expect(await screen.findByText("Green")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });
});
