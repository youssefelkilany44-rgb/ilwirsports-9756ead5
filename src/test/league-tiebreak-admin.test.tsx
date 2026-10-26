/**
 * Spec 024 T043 (US6, FR-037): ILWIR-only tie-break version control. Staff cannot change it.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TiebreakVersionControl } from "@/components/leagues/admin/TiebreakVersionControl";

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

describe("T043 tie-break version control", () => {
  it("staff (canEdit false) see the version as text and get no control", () => {
    renderEn(<TiebreakVersionControl value="v1-pts-gd-gs-h2h" canEdit={false} busy={false} onSave={vi.fn()} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
    expect(screen.getByText(/v1-pts-gd-gs-h2h/)).toBeTruthy();
  });

  it("an ILWIR admin sees exactly v1 and v2 and saves the chosen version", async () => {
    const onSave = vi.fn();
    renderEn(<TiebreakVersionControl value="v1-pts-gd-gs-h2h" canEdit busy={false} onSave={onSave} />);
    const select = screen.getByRole("combobox", { name: /tie-break/i }) as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(["v1-pts-gd-gs-h2h", "v2-pts-gd-gs-h2h-fairplay"]);
    await userEvent.selectOptions(select, "v2-pts-gd-gs-h2h-fairplay");
    await userEvent.click(screen.getByRole("button", { name: /save tie-break/i }));
    expect(onSave).toHaveBeenCalledWith("v2-pts-gd-gs-h2h-fairplay");
  });
});
