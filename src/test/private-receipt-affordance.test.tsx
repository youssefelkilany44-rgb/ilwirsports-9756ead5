/**
 * The payments console receipt tile must look tappable.
 *
 * Live defect: thumbnail mode rendered a blurred square with no affordance, so
 * the host could not tell it was a control and never opened the receipt.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PrivateReceiptImage } from "@/components/sessions/PrivateReceiptImage";

const SRC = "data:image/png;base64,iVBORw0KGgo=";

describe("PrivateReceiptImage thumbnail mode", () => {
  it("renders a visual expand affordance without nesting a button", () => {
    const { container } = render(
      <button type="button" aria-label="View payment receipt full screen">
        <PrivateReceiptImage src={SRC} alt="Receipt" thumbnail bands={false} />
      </button>,
    );
    // Exactly one interactive element — the parent tile. A nested button would
    // be invalid HTML and would break keyboard activation.
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(container.querySelectorAll("button")).toHaveLength(1);
    // The affordance glyph is present (lucide renders an svg).
    expect(container.querySelector("svg")).not.toBeNull();
    // Privacy blur is retained.
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.style.filter).toContain("blur");
    // Decorative in thumbnail mode — the parent button carries the label.
    expect(img.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the explicit reveal control in full mode", () => {
    render(<PrivateReceiptImage src={SRC} alt="Receipt" />);
    const reveal = screen.getByRole("button", { name: /reveal sensitive details/i });
    fireEvent.click(reveal);
    expect(screen.getByRole("button", { name: /hide sensitive details/i })).toBeInTheDocument();
  });
});
