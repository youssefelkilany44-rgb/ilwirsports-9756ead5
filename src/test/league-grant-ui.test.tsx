/**
 * Spec 024 T044 (US6, FR-024, FR-025, FR-026): grant UI. Seven stage checkboxes, no admin option,
 * revoke needs a reason of at least 8 characters.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LeagueStaffGrantsPanel, type PanelGrant } from "@/components/leagues/admin/LeagueStaffGrantsPanel";

import { LocaleStoreProvider } from "@/lib/i18n";
import type { ReactElement, ReactNode } from "react";

function EnWrapper({ children }: { children: ReactNode }) {
  return <LocaleStoreProvider initial="en">{children}</LocaleStoreProvider>;
}
/** Renders with the English locale store, as the app does. */
function renderEn(ui: ReactElement) {
  return render(ui, { wrapper: EnWrapper });
}

afterEach(cleanup);

const LEAGUE = "11111111-1111-4111-8111-111111111111";
const USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GRANTS: PanelGrant[] = [
  { id: "g1", user_id: USER, stages: ["setup", "teams"], expires_at: null, revoked_at: null },
];

describe("T044 grant UI", () => {
  it("offers exactly the seven league stages and never admin", () => {
    renderEn(<LeagueStaffGrantsPanel leagueId={LEAGUE} grants={[]} busy={false} onGrant={vi.fn()} onRevoke={vi.fn()} />);
    const boxes = screen.getAllByRole("checkbox").map((b) => b.getAttribute("data-stage"));
    expect(boxes).toEqual(["setup", "teams", "fixtures", "results", "disputes", "media", "close"]);
    expect(screen.queryByRole("checkbox", { name: /admin/i })).toBeNull();
  });

  it("grants the ticked stages for the user id typed", async () => {
    const onGrant = vi.fn();
    renderEn(<LeagueStaffGrantsPanel leagueId={LEAGUE} grants={[]} busy={false} onGrant={onGrant} onRevoke={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/user id/i), USER);
    await userEvent.click(screen.getByRole("checkbox", { name: /setup/i }));
    await userEvent.click(screen.getByRole("checkbox", { name: /fixtures/i }));
    await userEvent.click(screen.getByRole("button", { name: /grant access/i }));
    expect(onGrant).toHaveBeenCalledWith({ userId: USER, stages: ["setup", "fixtures"], expiresAt: null });
  });

  it("does not grant with no stage ticked", async () => {
    const onGrant = vi.fn();
    renderEn(<LeagueStaffGrantsPanel leagueId={LEAGUE} grants={[]} busy={false} onGrant={onGrant} onRevoke={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/user id/i), USER);
    expect(screen.getByRole("button", { name: /grant access/i }).hasAttribute("disabled")).toBe(true);
  });

  it("revoke stays disabled until the reason is at least 8 characters, then calls onRevoke", async () => {
    const onRevoke = vi.fn();
    renderEn(<LeagueStaffGrantsPanel leagueId={LEAGUE} grants={GRANTS} busy={false} onGrant={vi.fn()} onRevoke={onRevoke} />);
    const revoke = screen.getByRole("button", { name: /revoke/i });
    expect(revoke.hasAttribute("disabled")).toBe(true);
    await userEvent.type(screen.getByLabelText(/revoke reason/i), "short");
    expect(revoke.hasAttribute("disabled")).toBe(true);
    await userEvent.type(screen.getByLabelText(/revoke reason/i), "-enough");
    expect(revoke.hasAttribute("disabled")).toBe(false);
    await userEvent.click(revoke);
    expect(onRevoke).toHaveBeenCalledWith({ grantId: "g1", reason: "short-enough" });
  });
});
