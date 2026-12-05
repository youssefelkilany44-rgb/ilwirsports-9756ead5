import { useRef, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useDialogA11y } from "@/lib/dialog-a11y";
import { buildClaimShareUrl } from "@/components/store/ShareClaimCard";
import { supabaseHeroSrcSet } from "@/components/store/ProductGallery";

function Harness() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDialogA11y(open, ref, () => setOpen(false));
  return (
    <div>
      <button onClick={() => setOpen(true)}>Get it free</button>
      {open && (
        <div ref={ref} role="dialog" aria-modal="true" aria-label="Claim" tabIndex={-1}>
          <button aria-label="Cancel" onClick={() => setOpen(false)} />
          <input aria-label="Email" data-autofocus="" />
          <button>Confirm</button>
        </div>
      )}
    </div>
  );
}

afterEach(cleanup);

describe("claim dialog keyboard behaviour (WCAG 2.4.3)", () => {
  it("moves focus into the dialog on open", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<Harness />);
    // Act
    await user.click(screen.getByText("Get it free"));
    // Assert
    expect(screen.getByLabelText("Email")).toHaveFocus();
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByText("Get it free");
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("traps Tab and Shift+Tab inside the dialog", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("Get it free"));
    await user.tab();
    expect(screen.getByText("Confirm")).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Cancel")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText("Confirm")).toHaveFocus();
  });
});

describe("post-claim WhatsApp share link", () => {
  it("prefills text with the product URL", () => {
    const url = buildClaimShareUrl(
      "25 Qur'anic Duas for Kids",
      "25-quranic-duas-for-kids-easy-to-master",
    );
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    const text = decodeURIComponent(url.split("text=")[1]);
    expect(text).toContain("25 Qur'anic Duas for Kids");
    expect(text).toContain(
      "https://ilwirsports.app/product/25-quranic-duas-for-kids-easy-to-master?",
    );
  });
});

describe("hero srcset for Supabase-hosted art", () => {
  it("builds resized render URLs and leaves other hosts alone", () => {
    const u = "https://x.supabase.co/storage/v1/object/public/store-assets/products/a.webp";
    const set = supabaseHeroSrcSet(u)!;
    expect(set).toContain(
      "/storage/v1/render/image/public/store-assets/products/a.webp?width=750&quality=75&resize=contain&v=20261205 750w",
    );
    expect(supabaseHeroSrcSet("https://cdn.example.com/a.webp")).toBeNull();
  });
});
