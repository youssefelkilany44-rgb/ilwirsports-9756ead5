/**
 * Slice 17 — markup snapshot tests for the shared Staff Lens surface
 * states (skeleton / empty / ErrorState) used by leaderboard, chats, and
 * discover. Catches accidental class/structure drift in the shared
 * `EmptyState` and `ErrorState` primitives, which would silently change
 * all three surfaces at once.
 *
 * These are lightweight HTML snapshots, not pixel diffs — they live in
 * the unit-test suite and need no Playwright runtime.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Trophy, MessageSquare, Compass } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";

afterEach(cleanup);

function Skeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" data-testid="skel" className="space-y-2 px-5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-2xl bg-card/40" />
      ))}
    </div>
  );
}

const surfaces = [
  { name: "leaderboard", icon: Trophy, emptyTitle: "No rankings yet" },
  { name: "chats", icon: MessageSquare, emptyTitle: "No conversations" },
  { name: "discover", icon: Compass, emptyTitle: "Nothing to discover" },
] as const;

describe("Staff Lens surface state snapshots", () => {
  for (const s of surfaces) {
    describe(s.name, () => {
      it("skeleton markup", () => {
        const { container } = render(<Skeleton />);
        expect(container.firstChild).toMatchSnapshot();
      });

      it("empty markup", () => {
        const { container } = render(
          <EmptyState icon={s.icon} title={s.emptyTitle} description="Check back soon." />,
        );
        expect(container.firstChild).toMatchSnapshot();
      });

      it("error markup", () => {
        const { container } = render(
          <ErrorState
            title="Couldn't load"
            description="Pull to refresh or try again."
            action={<button>Retry</button>}
          />,
        );
        expect(container.firstChild).toMatchSnapshot();
      });
    });
  }
});
