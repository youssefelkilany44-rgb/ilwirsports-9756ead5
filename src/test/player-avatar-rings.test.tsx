/**
 * DOM assertions that PlayerAvatar renders the correct premium ring class
 * on the four high-impact surfaces this refactor touches:
 *   - Admin users table
 *   - Blocked users list
 *   - Arena MVP picker roster
 *   - Public city hosts list
 *
 * We render PlayerAvatar directly (with tier fed the way each surface now
 * feeds it) rather than mounting the full route — the loaders are the
 * business logic, PlayerAvatar is the presentation contract.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const wrap = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PlayerIdentityProvider>{ui}</PlayerIdentityProvider>
    </QueryClientProvider>,
  );
};

const goldRing = "ring-gold";
const emeraldRing = "ring-emerald-400/80";
const defaultRing = "ring-white/10";

describe("PlayerAvatar premium ring — surface coverage", () => {
  it("admin users table row (elite) → gold ring", () => {
    const { container } = wrap(
      <PlayerAvatar
        userId="u1"
        displayName="Yusuf"
        avatarUrl={null}
        size={32}
        tier="elite"
        noOpen
      />,
    );
    expect(container.querySelector(`.${goldRing.replace("/", "\\/")}`)).toBeTruthy();
  });

  it("blocked users list row (pro) → emerald ring", () => {
    const { container } = wrap(
      <PlayerAvatar userId="u2" displayName="Ali" avatarUrl={null} size={36} tier="pro" noOpen />,
    );
    expect(container.innerHTML).toContain(emeraldRing);
  });

  it("arena MVP picker roster (free/null) → default subtle ring", () => {
    const { container } = wrap(
      <PlayerAvatar userId="u3" displayName="Zayd" avatarUrl={null} size={36} tier={null} noOpen />,
    );
    expect(container.innerHTML).toContain(defaultRing);
  });

  it("public city hosts (elite) → gold ring", () => {
    const { container } = wrap(
      <PlayerAvatar
        userId={null}
        displayName="hostname"
        avatarUrl={null}
        size={20}
        tier="elite"
        noOpen
      />,
    );
    expect(container.innerHTML).toContain(goldRing);
  });

  it("layout invariants — aspect-square, rounded-full, overflow-hidden on every tier", () => {
    for (const tier of ["elite", "pro", null] as const) {
      const { container } = wrap(
        <PlayerAvatar userId="u" displayName="X" avatarUrl={null} size={40} tier={tier} noOpen />,
      );
      const html = container.innerHTML;
      expect(html).toContain("aspect-square");
      expect(html).toContain("rounded-full");
      expect(html).toContain("overflow-hidden");
    }
  });
});
