/**
 * Extended Staff Lens surface snapshots for player profile and staff
 * settings across authorized vs unauthorized × killSwitchEnabled on/off.
 *
 * Mirrors the leaderboard/chats/discover snapshot suite. Uses lightweight
 * markup snapshots of the shared `EmptyState` / `ErrorState` primitives
 * plus an inline `Skeleton`, gated by a tiny `Surface` harness that
 * applies the same `derivePermissions`-style gate the real surfaces use.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { UserCircle2, Settings as SettingsIcon } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";

afterEach(cleanup);

function Skeleton() {
  return (
    <div aria-busy="true" data-testid="skel" className="space-y-2 px-5">
      <div className="h-10 rounded-2xl bg-card/40" />
      <div className="h-10 rounded-2xl bg-card/40" />
    </div>
  );
}

type LensCtx = { enabled: boolean; killSwitchEnabled: boolean };
const gated = (ctx: LensCtx) => ctx.enabled && ctx.killSwitchEnabled;

function Surface({
  state,
  ctx,
  icon,
  emptyTitle,
}: {
  state: "loading" | "empty" | "error";
  ctx: LensCtx;
  icon: typeof UserCircle2;
  emptyTitle: string;
}) {
  if (!gated(ctx)) return <div data-testid="hidden" />;
  if (state === "loading") return <Skeleton />;
  if (state === "empty")
    return <EmptyState icon={icon} title={emptyTitle} description="Nothing here yet." />;
  return (
    <ErrorState
      title="Couldn't load"
      description="Pull to refresh or try again."
      action={<button>Retry</button>}
    />
  );
}

const surfaces = [
  { name: "player-profile", icon: UserCircle2, emptyTitle: "No profile data" },
  { name: "staff-settings", icon: SettingsIcon, emptyTitle: "No settings to show" },
] as const;

const matrix: Array<{ label: string; ctx: LensCtx }> = [
  { label: "authorized + killSwitch on", ctx: { enabled: true, killSwitchEnabled: true } },
  { label: "authorized + killSwitch off", ctx: { enabled: true, killSwitchEnabled: false } },
  { label: "unauthorized + killSwitch on", ctx: { enabled: false, killSwitchEnabled: true } },
  { label: "unauthorized + killSwitch off", ctx: { enabled: false, killSwitchEnabled: false } },
];

describe("Extended Staff Lens surface snapshots", () => {
  for (const s of surfaces) {
    describe(s.name, () => {
      for (const m of matrix) {
        for (const state of ["loading", "empty", "error"] as const) {
          it(`${m.label} — ${state}`, () => {
            const { container } = render(
              <Surface state={state} ctx={m.ctx} icon={s.icon} emptyTitle={s.emptyTitle} />,
            );
            expect(container.firstChild).toMatchSnapshot();
          });
        }
      }
    });
  }
});
