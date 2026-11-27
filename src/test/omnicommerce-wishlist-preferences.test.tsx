import React from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => h.save }));
vi.mock("@/lib/wishlist-alert-preferences.functions", () => ({
  setMyWishlistAlertPreferences: vi.fn(),
}));
import { WishlistAlertPreferences } from "@/components/store/WishlistAlertPreferences";
describe("explicit wishlist alert preferences", () => {
  beforeEach(() => h.save.mockReset());
  afterEach(cleanup);
  it("legacy default-true prefs display off; explicit save changes only requested item preferences", async () => {
    const onSaved = vi.fn();
    h.save.mockResolvedValueOnce({
      id: "w",
      preferences: { confirmed: true, price_drop: true, back_in_stock: false, low_stock: false },
    });
    render(
      <WishlistAlertPreferences
        id="w"
        prefs={{ price_drop: true, back_in_stock: true, low_stock: true }}
        onSaved={onSaved}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Email alerts.*Off/ }));
    expect(screen.getByRole("checkbox", { name: "Price drops" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Price drops" }));
    fireEvent.click(screen.getByRole("button", { name: "Save alert preferences" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(h.save).toHaveBeenCalledWith({
      data: { id: "w", preferences: { price_drop: true, back_in_stock: false, low_stock: false } },
    });
    expect(screen.getByRole("status")).toHaveTextContent("verified email and marketing consent");
  });
  it("failed update never claims saved", async () => {
    h.save.mockRejectedValueOnce(new Error("network"));
    const onSaved = vi.fn();
    render(<WishlistAlertPreferences id="w" prefs={null} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /Email alerts.*Off/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save alert preferences" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("not confirmed"));
    expect(onSaved).not.toHaveBeenCalled();
  });
});
