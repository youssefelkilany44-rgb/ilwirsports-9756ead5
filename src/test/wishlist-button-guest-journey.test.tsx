import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WishlistButton } from "@/components/store/WishlistButton";
import { supabase } from "@/integrations/supabase/client";

// Mock TanStack Start useServerFn
const mockToggleWishlist = vi.fn();
const mockSaveGuestWishlist = vi.fn();
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: any) => {
    if (fn.name === "toggleWishlist") return mockToggleWishlist;
    if (fn.name === "saveGuestWishlist") return mockSaveGuestWishlist;
    return vi.fn();
  },
}));

vi.mock("@/lib/store.functions", () => ({
  toggleWishlist: function toggleWishlist() {},
  saveGuestWishlist: function saveGuestWishlist() {},
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => {
      const dict: Record<string, string> = {
        "store.wishlist.title": "Save to wishlist",
        "store.wishlist.saved": "Saved",
        "store.wishlist.save": "Save",
        "store.wishlist.savedAria": "Remove from wishlist",
        "store.wishlist.saveAria": "Add to wishlist",
        "store.wishlist.savedMessage": "Saved! We sent a link to your email.",
        "store.wishlist.emailPlaceholder": "you@example.com",
        "store.wishlist.submit": "Save item",
      };
      return dict[key] || key;
    },
  }),
}));

describe("WishlistButton guest & member journey (S-C05)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("control / hypothesis resolution: guest with no stored email opens capture popover (explaining TestSprite unconfirmed report)", async () => {
    vi.spyOn(supabase.auth, "getUser").mockResolvedValue({
      data: { user: null },
      error: null,
    } as any);

    render(<WishlistButton productId="prod-123" variant="inline" />);

    // Wait for auth check to finish
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Add to wishlist/i })).toBeInTheDocument();
    });

    const button = screen.getByRole("button", { name: /Add to wishlist/i });
    fireEvent.click(button);

    // Popover must open because guest has no stored email
    expect(await screen.findByText("Save to wishlist")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("you@example.com")).toBeInTheDocument();

    // Heart is NOT filled yet — proves TestSprite reported 'never fills' prematurely without completing the flow
    const heartIcon = button.querySelector("svg");
    expect(heartIcon).not.toHaveClass("fill-amber-300");
  });

  it("completing guest capture popover fills the heart and persists in localStorage", async () => {
    vi.spyOn(supabase.auth, "getUser").mockResolvedValue({
      data: { user: null },
      error: null,
    } as any);

    mockSaveGuestWishlist.mockResolvedValue({ saved: true });

    render(<WishlistButton productId="prod-456" variant="inline" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Add to wishlist/i })).toBeInTheDocument();
    });

    // Open popover
    fireEvent.click(screen.getByRole("button", { name: /Add to wishlist/i }));

    // Type guest email
    const input = await screen.findByPlaceholderText("you@example.com");
    fireEvent.change(input, { target: { value: "guest@example.com" } });

    // Submit form
    const submitBtn = screen.getByRole("button", { name: "Save" });
    fireEvent.click(submitBtn);

    // Verify server fn hit with expected payload
    await waitFor(() => {
      expect(mockSaveGuestWishlist).toHaveBeenCalledWith({
        data: { product_id: "prod-456", guest_email: "guest@example.com" },
      });
    });

    // Verify localStorage persistence
    expect(localStorage.getItem("ilwir_wishlist_guest_email")).toBe("guest@example.com");
    expect(JSON.parse(localStorage.getItem("ilwir_wishlist_guest_saves") || "[]")).toContain("prod-456");

    // Heart is now FILLED
    const button = screen.getByRole("button", { name: /Remove from wishlist/i });
    const heartIcon = button.querySelector("svg");
    expect(heartIcon).toHaveClass("fill-amber-300");
  });

  it("reload survival: guest with saved productId in localStorage mounts with filled heart", async () => {
    vi.spyOn(supabase.auth, "getUser").mockResolvedValue({
      data: { user: null },
      error: null,
    } as any);

    // Seed prior save in localStorage
    localStorage.setItem("ilwir_wishlist_guest_saves", JSON.stringify(["prod-789"]));
    localStorage.setItem("ilwir_wishlist_guest_email", "guest@example.com");

    render(<WishlistButton productId="prod-789" variant="inline" />);

    // Survives reload: button mounts with saved state
    await waitFor(() => {
      const button = screen.getByRole("button", { name: /Remove from wishlist/i });
      expect(button).toBeInTheDocument();
      const heartIcon = button.querySelector("svg");
      expect(heartIcon).toHaveClass("fill-amber-300");
    });
  });
});
