import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GuestCheckoutField } from "@/routes/checkout.guest";

describe("guest checkout browser semantics", () => {
  it("associates the visible label and forwards autofill metadata", () => {
    render(
      <GuestCheckoutField
        id="guest-email"
        name="email"
        label="Email"
        autoComplete="email"
        type="email"
        value=""
        onChange={vi.fn()}
      />,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("id", "guest-email");
    expect(input).toHaveAttribute("name", "email");
    expect(input).toHaveAttribute("autocomplete", "email");
    expect(input).toHaveAttribute("type", "email");
  });

  it("supports every guest delivery field through the shared input", () => {
    const cases = [
      ["guest-name", "name", "Full name", "shipping name"],
      ["guest-phone", "phone", "Phone", "shipping tel"],
      ["guest-address", "address", "Address", "shipping address-line1"],
      ["guest-city", "city", "City", "shipping address-level2"],
      ["guest-postcode", "postcode", "Postcode", "shipping postal-code"],
      ["guest-country", "country", "Country", "shipping country"],
    ] as const;

    for (const [id, name, label, autoComplete] of cases) {
      const { unmount } = render(
        <GuestCheckoutField
          id={id}
          name={name}
          label={label}
          autoComplete={autoComplete}
          value=""
          onChange={vi.fn()}
        />,
      );
      const input = screen.getByLabelText(label);
      expect(input).toHaveAttribute("id", id);
      expect(input).toHaveAttribute("name", name);
      expect(input).toHaveAttribute("autocomplete", autoComplete);
      unmount();
    }
  });
});
