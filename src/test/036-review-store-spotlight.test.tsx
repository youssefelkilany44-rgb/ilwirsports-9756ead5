import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { selectReviewStoreHighlights } from "@/lib/review-store-products";
import { ReviewStoreSpotlight } from "@/components/reviews/ReviewStoreSpotlight";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...props }: any) => (
    <a href={to === "/product/$slug" ? `/product/${params?.slug}` : to} {...props}>{children}</a>
  ),
}));

afterEach(cleanup);

describe("Spec 036 session-review store showcase", () => {
  const publicRows = [
    { id: "1", slug: "kit", title: "Match Kit", product_kind: "physical", price_cents: 7500, currency: "MYR", status: "published" },
    { id: "2", slug: "boost", title: "2x XP", product_kind: "power_up", price_cents: 2000 },
    { id: "3", slug: "guide", title: "Match Guide", product_kind: "digital_download", price_cents: 0 },
    { id: "4", slug: "course", title: "Online Training", product_kind: "external_link", price_cents: 3500 },
    { id: "5", slug: "secret", title: "Hidden Boost", product_kind: "physical", metadata: { power_up: {} } },
  ];

  it("includes published physical, digital and free products, excluding every power-up", () => {
    const list = selectReviewStoreHighlights(publicRows);
    expect(list.map((p) => p.slug)).toEqual(["kit", "guide", "course"]);
    expect(list[1]?.priceCents).toBe(0);
  });

  it("renders compact gold product CTAs linked to real PDPs, with a full store link", () => {
    render(<ReviewStoreSpotlight products={selectReviewStoreHighlights(publicRows)} />);
    expect(screen.getByRole("heading", { name: /discover the store/i })).toBeInTheDocument();
    expect(screen.getByText("Free product")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /explore match kit in the ilwir store/i })).toHaveAttribute("href", "/product/kit");
    expect(screen.getByRole("link", { name: /explore match guide in the ilwir store/i })).toHaveAttribute("href", "/product/guide");
    expect(screen.getByRole("link", { name: /browse the full collection/i })).toHaveAttribute("href", "/store");
    expect(screen.queryByText("2x XP")).not.toBeInTheDocument();
  });

  it("does not show an empty marketing panel while store data is unavailable", () => {
    const { container } = render(<ReviewStoreSpotlight products={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
