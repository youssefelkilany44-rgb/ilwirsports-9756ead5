// @vitest-environment happy-dom
/**
 * 015 T052 — host scanner decisions + review queue.
 *
 * Covers: each decision renders its chip + plain-language reason; an
 * anomaly-flagged proof cannot be confirmed by the host ("Admin review"); and
 * a non-host is refused with safe copy (never raw DB text). RPCs are mocked —
 * no network.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

const listReviews = vi.fn();
const resolveReview = vi.fn();
vi.mock("@/lib/attendance.functions", () => ({
  getMyAttendancePass: vi.fn(),
  listAttendanceReviews: (...a: any[]) => listReviews(...a),
  resolveAttendanceReview: (...a: any[]) => resolveReview(...a),
}));

const queueState: { data: any; isLoading: boolean; error: any } = {
  data: null,
  isLoading: false,
  error: null,
};
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => queueState,
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: vi.fn(), channel: () => ({ on: () => ({}) }), removeChannel: vi.fn() },
}));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: vi.fn(),
  safeRemoveChannel: vi.fn(),
}));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-1" }));
vi.mock("@/components/sessions/XpCelebration", () => ({ XpCelebration: () => null }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackOnce: vi.fn() }));
vi.mock("sonner", () => {
  const toast: any = vi.fn();
  toast.success = vi.fn();
  toast.error = vi.fn();
  return { toast };
});
vi.mock("qrcode", () => ({ default: { toCanvas: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(({ children, ...rest }, ref) =>
      React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return { motion, AnimatePresence: ({ children }: any) => <>{children}</> };
});

import {
  AttendanceDecisionChip,
  AttendanceReviewQueue,
} from "@/components/sessions/QrAttendancePass";
import { resolveAttendanceReviewCore, canHostResolveReview } from "@/lib/attendance/presence";

beforeEach(() => {
  queueState.data = { items: [] };
  queueState.isLoading = false;
  queueState.error = null;
  listReviews.mockReset();
  resolveReview.mockReset();
  resolveReview.mockResolvedValue({ ok: true, decision: "accept" });
});

afterEach(() => cleanup());

describe("T052 decision chips", () => {
  it("renders Accepted with its plain-language reason", () => {
    render(
      <AttendanceDecisionChip
        decision="accept"
        reasons={["player_in_geofence", "accuracy_ok"]}
        confidence={90}
      />,
    );
    const el = screen.getByTestId("attendance-decision");
    expect(el.getAttribute("data-decision")).toBe("accept");
    expect(el.textContent ?? "").toContain("Accepted");
    expect(el.textContent ?? "").toContain("Player is at the venue");
    expect(el.textContent ?? "").toContain("Good location accuracy");
  });

  it("renders Needs review", () => {
    render(<AttendanceDecisionChip decision="review" reasons={["location_denied"]} />);
    const el = screen.getByTestId("attendance-decision");
    expect(el.getAttribute("data-decision")).toBe("review");
    expect(el.textContent ?? "").toContain("Needs review");
    expect(el.textContent ?? "").toContain("Player's location is off");
  });

  it("renders Rejected", () => {
    render(<AttendanceDecisionChip decision="reject" reasons={["geo_far"]} />);
    const el = screen.getByTestId("attendance-decision");
    expect(el.getAttribute("data-decision")).toBe("reject");
    expect(el.textContent ?? "").toContain("Rejected");
    expect(el.textContent ?? "").toContain("Clearly outside the venue");
  });
});

describe("T052 host review queue", () => {
  it("cannot confirm an anomaly-flagged proof — shows Admin review instead", () => {
    queueState.data = {
      items: [
        {
          id: "proof-anomaly",
          decision: "review",
          anomaly: true,
          signals: { anomaly: true },
          reasons: ["shared_device"],
          player: { display_name: "Ali" },
        },
      ],
    };
    render(<AttendanceReviewQueue sessionId="sess-1" />);

    expect(screen.getByTestId("review-item").getAttribute("data-anomaly")).toBe("true");
    expect(screen.getByText("Admin review")).toBeTruthy();
    const confirm = screen.getByTestId("confirm-disabled") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(screen.queryByTestId("confirm-review")).toBeNull();
  });

  it("lets the host confirm a non-anomaly review via resolve_attendance_review", async () => {
    queueState.data = {
      items: [
        {
          id: "proof-clean",
          decision: "review",
          anomaly: false,
          reasons: ["location_denied"],
          player: { display_name: "Siti" },
        },
      ],
    };
    render(<AttendanceReviewQueue sessionId="sess-1" />);

    const confirm = screen.getByTestId("confirm-review") as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    confirm.click();
    await waitFor(() =>
      expect(resolveReview).toHaveBeenCalledWith({
        data: { proof_id: "proof-clean", approve: true, note: null },
      }),
    );
  });

  it("refuses a non-host with safe copy, never raw DB text", async () => {
    queueState.error = new Error("Only the host can review attendance.");
    render(<AttendanceReviewQueue sessionId="sess-1" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent ?? "").toContain("Only the host can review attendance.");
    expect(alert.textContent ?? "").not.toMatch(/permission denied for table/i);
  });
});

describe("T052 review authority mapping", () => {
  it("maps a not_authorized RPC error to safe copy (non-host refused)", async () => {
    const fake = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "not_authorized" } }),
    };
    await expect(
      resolveAttendanceReviewCore(fake, { proof_id: "p1", approve: true, note: null }),
    ).rejects.toThrow("Only the host can do that.");
  });

  it("maps admin_review_required so a host cannot bypass an anomaly", async () => {
    const fake = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "admin_review_required" } }),
    };
    await expect(
      resolveAttendanceReviewCore(fake, { proof_id: "p1", approve: true, note: null }),
    ).rejects.toThrow(/admin review/i);
  });

  it("canHostResolveReview is false for anomaly proofs, true otherwise", () => {
    expect(canHostResolveReview({ decision: "review", signals: { anomaly: true } })).toBe(false);
    expect(canHostResolveReview({ decision: "review", reasons: ["shared_device"] })).toBe(false);
    expect(canHostResolveReview({ decision: "review", signals: {} })).toBe(true);
    expect(canHostResolveReview({ decision: "accept" })).toBe(false);
  });
});
