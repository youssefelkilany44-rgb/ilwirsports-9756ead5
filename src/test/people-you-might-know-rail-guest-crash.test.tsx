import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Regression lock for the deployed /chats crash: PeopleYouMightKnowRail
 * received a non-array error payload after an unauthenticated 401 and called
 * .filter() on it → "TypeError: (v ?? []).filter is not a function" crashed
 * the whole Chats tab.
 *
 * The auth-gated suggestPeopleYouMightKnow server fn can RESOLVE (not reject)
 * with an error object, so `?? []` never engages. The fix narrows with
 * Array.isArray() at the render site AND coerces via withAuthFallbackArray at
 * the queryFn. We drive useQuery's return value directly so the test isolates
 * the render guard against any shape the query can yield.
 */
let mockData: unknown;

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mockData }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/social-extras.functions", () => ({ suggestPeopleYouMightKnow: vi.fn() }));
vi.mock("@/lib/social.functions", () => ({ requestFriend: vi.fn() }));
vi.mock("@/components/identity/PlayerIdentityProvider", () => ({
  useOpenPlayer: () => () => {},
}));

import { PeopleYouMightKnowRail } from "@/components/social/PeopleYouMightKnowRail";

const person = (over: Record<string, unknown> = {}) => ({
  user_id: "u-1",
  display_name: "Aisha",
  username: "aisha",
  avatar_url: null,
  display_tier: null,
  mutual_friends: 2,
  shared_clubs: 1,
  sessions_together: 0,
  reason: "2 mutual friends",
  last_seen_at: null,
  ...over,
});

afterEach(() => {
  cleanup();
  mockData = undefined;
});

describe("PeopleYouMightKnowRail — guest / non-array resilience", () => {
  it("renders nothing (no throw) on the production 401 error payload", () => {
    mockData = { error: "Unauthorized: No authorization header provided", status: 401 };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<PeopleYouMightKnowRail />);
    expect(container).toBeEmptyDOMElement();
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("renders nothing for undefined / null / string / number payloads", () => {
    for (const payload of [undefined, null, "nope", 42]) {
      mockData = payload;
      const { container } = render(<PeopleYouMightKnowRail />);
      expect(container).toBeEmptyDOMElement();
      cleanup();
    }
  });

  it("renders the normal empty state (hidden rail) for an empty array", () => {
    mockData = [];
    const { container } = render(<PeopleYouMightKnowRail />);
    expect(container).toBeEmptyDOMElement();
  });

  it("fails gracefully on an unexpected non-array object shape", () => {
    mockData = { data: [person()], message: "ok" };
    const { container } = render(<PeopleYouMightKnowRail />);
    expect(container).toBeEmptyDOMElement();
  });

  it("signed-in path unchanged: valid array renders names, reasons, actions", () => {
    mockData = [
      person(),
      person({ user_id: "u-2", display_name: "Bilal", username: "bilal", reason: "1 shared club" }),
    ];
    const { container } = render(<PeopleYouMightKnowRail />);
    expect(container.textContent).toContain("Aisha");
    expect(container.textContent).toContain("Bilal");
    expect(container.textContent).toContain("2 mutual friends");
    expect(container.textContent).toContain("1 shared club");
    expect(container.querySelectorAll("button").length).toBeGreaterThan(0);
  });
});
